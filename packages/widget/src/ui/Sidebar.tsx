import type { CommentPreview, ThreadSummary } from '@tack/shared'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { commentLink, stateHref } from '../link'
import { Avatar, PersonName, useGuestMark } from '../people'
import type { Docked, ListStatus, State } from '../state'
import { stateKey } from '../state-key'
import { safe } from '../sync'
import { excerpt, safeHref } from '../thread'

import { relativeTime } from '../time'
import type { AnchorStatus } from '../track'
import { isUnread } from '../unread'
import { AccountRow } from './AccountRow'
import { CloseButton } from './CloseButton'
import { fadeTop } from './fade'
import { useLeave } from './motion'
import type { AnchorCache } from './Pins'
import { revealPin } from './reveal'
import { SheetGrip } from './SheetGrip'
import { useSheetDrag, useSheetViewport } from './sheet'
import { composing, ListView, ThreadView, TICK_MS } from './ThreadCard'

export const MAX_ROWS = 200
const SCROLL_WAIT_MS = 1000

type Groups = {
  here: ThreadSummary[]
  notOnScreen: ThreadSummary[]
  otherStates: ThreadSummary[]
  otherPages: ThreadSummary[]
}

function byNewest(a: ThreadSummary, b: ThreadSummary): number {
  return b.lastActivityAt - a.lastActivityAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function groupThreads(
  threads: ThreadSummary[],
  ctx: { path: string; stateKey: string; resolved: (t: ThreadSummary) => AnchorStatus },
): Groups {
  const groups: Groups = { here: [], notOnScreen: [], otherStates: [], otherPages: [] }
  for (const t of [...threads].sort(byNewest)) {
    if (t.pagePath !== ctx.path) groups.otherPages.push(t)
    else if (stateKey(t.pageUrl) !== ctx.stateKey) groups.otherStates.push(t)
    else if (ctx.resolved(t) === 'missing') groups.notOnScreen.push(t)
    else groups.here.push(t)
  }
  return groups
}

export function filterThreads(
  threads: ThreadSummary[],
  opts: { query: string; status: ListStatus; onlyMine: boolean; myId: string | null },
): ThreadSummary[] {
  const query = opts.query.trim().toLowerCase()
  return threads.filter((t) => {
    if (t.status !== opts.status) return false
    if (opts.onlyMine && (opts.myId === null || t.createdBy.id !== opts.myId)) return false
    if (!query) return true
    return [
      t.createdBy.name,
      t.pagePath,
      t.firstComment?.body,
      t.latestComment?.author.name,
      t.latestComment?.body,
    ].some((field) => field?.toLowerCase().includes(query))
  })
}

export function newestRows(
  threads: ThreadSummary[],
  max = MAX_ROWS,
): { rows: ThreadSummary[]; more: boolean } {
  if (threads.length <= max) return { rows: threads, more: false }
  return { rows: [...threads].sort(byNewest).slice(0, max), more: true }
}

export function pageLabel(t: ThreadSummary, origin: string): string {
  try {
    const url = new URL(t.pageUrl)
    return url.origin === origin ? t.pagePath : `${url.host}${t.pagePath}`
  } catch {
    return t.pagePath
  }
}

function awayHref(
  t: ThreadSummary,
  place: 'state' | 'other',
  origin: string,
  reviewCode: string,
): string | null {
  const href = safeHref(t.pageUrl)
  if (!href) return null
  if (place === 'state') return commentLink(stateHref(href, location.href) ?? href, t.id, null)
  return commentLink(href, t.id, new URL(href).origin === origin ? null : reviewCode)
}

function stateLabel(t: ThreadSummary): string {
  const params = [...new URLSearchParams(stateKey(t.pageUrl))]
  return params.length > 0
    ? params.map(([name, value]) => (value ? `${name}=${value}` : name)).join(', ')
    : 'Default state'
}

type RowOpen = 'page' | Exclude<Docked, null>

export function rowAction(
  place: AnchorStatus,
  opts: { resolved: boolean; sheet: boolean },
): RowOpen {
  if (place === 'hidden' || place === 'missing') return place
  if (opts.resolved && opts.sheet) return 'sheet'
  return 'page'
}

const ROW_TEXT_MAX = 200

function commentText(t: ThreadSummary): string {
  return t.firstComment ? excerpt(t.firstComment.body, ROW_TEXT_MAX) : ''
}

function latestReply(t: ThreadSummary): CommentPreview | null {
  return t.commentCount > 1 ? t.latestComment : null
}

export function rowLabel(
  t: ThreadSummary,
  now: number,
  opts: { unread: boolean; where: string | null },
): string {
  const reply = latestReply(t)
  return [
    t.createdBy.name,
    relativeTime(t.lastActivityAt, now),
    commentText(t),
    reply ? `${reply.author.name}: ${excerpt(reply.body, ROW_TEXT_MAX)}` : null,
    t.commentCount > 1 ? `${t.commentCount} comments` : null,
    t.size,
    opts.where,
    opts.unread ? 'unread' : null,
  ]
    .filter((part) => !!part)
    .join(', ')
}

function CountIcon() {
  return (
    <svg class="count-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        class="soft"
        d="M8 2.5a5.5 5.5 0 1 1 0 11H3.8a1.3 1.3 0 0 1-1.3-1.3V8A5.5 5.5 0 0 1 8 2.5Z"
      />
    </svg>
  )
}

const SIZE_ICONS: Record<ThreadSummary['size'], string> = {
  phone:
    'M6.25 2h3.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-3.5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 6.25 2ZM7.25 11.75h1.5',
  tablet:
    'M4.5 2h7A1.5 1.5 0 0 1 13 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5v-9A1.5 1.5 0 0 1 4.5 2ZM7.25 11.75h1.5',
  desktop:
    'M3.25 3h9.5A1.25 1.25 0 0 1 14 4.25v5.5A1.25 1.25 0 0 1 12.75 11h-9.5A1.25 1.25 0 0 1 2 9.75v-5.5A1.25 1.25 0 0 1 3.25 3ZM6 13.5h4M8 11v2.5',
}

function SizeIcon({ size }: { size: ThreadSummary['size'] }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={SIZE_ICONS[size]} />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M11.75 7.25a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM10.5 10.5l3 3" />
    </svg>
  )
}

type RowPlace = AnchorStatus | 'state' | 'other'

export function ThreadRow({
  thread,
  now,
  unread,
  place,
  origin = location.origin,
  reviewCode = '',
  open = false,
  onChoose,
}: {
  thread: ThreadSummary
  now: number
  unread: boolean
  place: RowPlace
  origin?: string
  reviewCode?: string
  open?: boolean
  onChoose?: () => void
}) {
  const away = place === 'other' || place === 'state'
  const where = place === 'state' ? stateLabel(thread) : pageLabel(thread, origin)
  const reply = latestReply(thread)
  const guestReply = useGuestMark(reply?.author)
  const content = (
    <>
      {unread && <span class="dot" aria-hidden="true" />}
      <Avatar person={thread.createdBy} />
      <span class="row-body">
        <span class="row-top">
          <PersonName person={thread.createdBy} />
          <span class="meta">{relativeTime(thread.lastActivityAt, now)}</span>
        </span>
        <span class="row-comment" dir="auto">
          {commentText(thread)}
        </span>
        {reply && (
          <span class="row-reply" dir="auto">
            <span class="row-reply-name">{reply.author.name}</span>
            {`${guestReply ? ' (Guest)' : ''}: ${excerpt(reply.body, ROW_TEXT_MAX)}`}
          </span>
        )}
        {away && <span class="row-path meta">{where}</span>}
        <span class="row-side meta">
          {thread.commentCount > 1 && (
            <span class="row-count">
              <CountIcon />
              {thread.commentCount}
            </span>
          )}
          <span class="row-size">
            <SizeIcon size={thread.size} />
            {thread.size}
          </span>
        </span>
      </span>
    </>
  )
  if (away) {
    const href = awayHref(thread, place, origin, reviewCode)
    if (!href) {
      return (
        <div class="list-row static" data-thread={thread.id}>
          {content}
        </div>
      )
    }
    return (
      <a
        class="list-row"
        href={href}
        data-thread={thread.id}
        aria-label={rowLabel(thread, now, { unread, where })}
      >
        {content}
      </a>
    )
  }
  return (
    <button
      type="button"
      class="list-row"
      aria-current={open ? 'true' : undefined}
      data-thread={thread.id}
      aria-label={rowLabel(thread, now, { unread, where: null })}
      onClick={onChoose}
    >
      {content}
    </button>
  )
}

function typingInField(root: Node | null): boolean {
  let active: Element | null = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  if (!active || root?.contains(active)) return false
  if (active instanceof HTMLElement && active.isContentEditable) return true
  if (active.localName === 'textarea' || active.localName === 'select') return true
  if (active.localName !== 'input') return false
  const type = (active as HTMLInputElement).type
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'range', 'color'].includes(
    type,
  )
}

const STATUSES: { value: ListStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
]

function StatusControl({ state, counts }: { state: State; counts: Record<ListStatus, number> }) {
  const current = state.listStatus.value
  return (
    <div class="segmented" role="radiogroup" aria-label="Status">
      {STATUSES.map((s) => (
        <label key={s.value} class="segment">
          <input
            type="radio"
            name="tack-list-status"
            value={s.value}
            checked={current === s.value}
            onChange={() => state.setListStatus(s.value)}
          />
          {s.label}
          <span class="n" aria-hidden="true">
            {counts[s.value]}
          </span>
        </label>
      ))}
    </div>
  )
}

function emptyText(query: string, onlyMine: boolean, status: ListStatus): string {
  if (query.trim() || onlyMine) return 'Nothing matches'
  if (status === 'open') return 'No comments yet'
  return 'No resolved comments'
}

function Group({ title, children }: { title?: string; children: ComponentChildren }) {
  return (
    <section class="list-group">
      {title && <h3 class="group-title">{title}</h3>}
      <ul class="list-rows">{children}</ul>
    </section>
  )
}

function SearchField({
  query,
  setQuery,
  inputRef,
}: {
  query: string
  setQuery: (query: string) => void
  inputRef?: { current: HTMLInputElement | null }
}) {
  return (
    <div class="search-wrap">
      <SearchIcon />
      <input
        ref={inputRef}
        class="field search"
        type="text"
        aria-label="Search comments"
        placeholder="Search comments"
        autocomplete="off"
        value={query}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
    </div>
  )
}

function OnlyMine({ on, setOn }: { on: boolean; setOn: (on: boolean) => void }) {
  return (
    <button type="button" class="switch" role="switch" aria-checked={on} onClick={() => setOn(!on)}>
      Only mine
      <span class="track" aria-hidden="true">
        <span class="thumb" />
      </span>
    </button>
  )
}

/** One row on a phone, so that the comments get the room. */
function PhoneHead({
  state,
  counts,
  query,
  setQuery,
  onlyMine,
  setOnlyMine,
  onClose,
  menuCancel,
}: {
  state: State
  counts: Record<ListStatus, number>
  query: string
  setQuery: (query: string) => void
  onlyMine: boolean
  setOnlyMine: (on: boolean) => void
  onClose: () => void
  menuCancel: { current: (() => boolean) | null }
}) {
  const [searching, setSearching] = useState(query !== '')
  const [menuOpen, setMenuOpen] = useState(false)
  const headRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLButtonElement>(null)

  // Shown by hand before the next render: iOS only opens the keyboard for a focus inside the tap.
  function show(search: boolean) {
    headRef.current?.toggleAttribute('data-searching', search)
    setSearching(search)
  }

  function openSearch() {
    setMenuOpen(false)
    show(true)
    inputRef.current?.focus({ preventScroll: true })
  }

  function closeSearch() {
    setQuery('')
    show(false)
    searchRef.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    const cancel = () => {
      if (menuOpen) {
        setMenuOpen(false)
        moreRef.current?.focus({ preventScroll: true })
      } else if (searching) closeSearch()
      else return false
      return true
    }
    menuCancel.current = cancel
    return () => {
      if (menuCancel.current === cancel) menuCancel.current = null
    }
  })

  useEffect(() => {
    if (!menuOpen) return
    const root = headRef.current?.closest('.list')
    const onDown = safe((event: Event) => {
      if (!(event.target as Element).closest('.menu-wrap')) setMenuOpen(false)
    })
    root?.addEventListener('pointerdown', onDown)
    return () => root?.removeEventListener('pointerdown', onDown)
  }, [menuOpen])

  return (
    <div class="list-head phone" ref={headRef} data-searching={searching ? '' : undefined}>
      <SearchField query={query} setQuery={setQuery} inputRef={inputRef} />
      <button type="button" class="text search-cancel" onClick={closeSearch}>
        Cancel
      </button>
      <StatusControl state={state} counts={counts} />
      <span class="head-actions">
        <button
          ref={searchRef}
          type="button"
          class="icon"
          aria-label="Search comments"
          onClick={openSearch}
        >
          <SearchIcon />
        </button>
        <span class="menu-wrap">
          <button
            ref={moreRef}
            type="button"
            class="icon"
            aria-label={onlyMine ? 'More, only mine is on' : 'More'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.75 8v.01M8 8v.01M12.25 8v.01" stroke-width="2" />
            </svg>
            {onlyMine && <span class="dot" aria-hidden="true" />}
          </button>
          {menuOpen && (
            <div class="menu list-menu">
              <OnlyMine on={onlyMine} setOn={setOnlyMine} />
              <AccountRow state={state} />
            </div>
          )}
        </span>
        <CloseButton onClose={onClose} />
      </span>
    </div>
  )
}

export function Sidebar({
  state,
  cache,
  places,
}: {
  state: State
  cache: AnchorCache
  places: string
}) {
  const [kept] = useState(() => state.takeList())
  const [query, setQuery] = useState(kept?.query ?? '')
  const [onlyMine, setOnlyMine] = useState(kept?.onlyMine ?? false)
  const [now, setNow] = useState(() => Date.now())
  const [waiting, setWaiting] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const savedScroll = useRef(kept?.scroll ?? 0)
  const cancelRef = useRef<(() => boolean) | null>(null)
  const status = state.listStatus.value
  const docked = state.docked.value
  const detailId = docked ? state.openThreadId.value : null
  const dockedIds = docked && !detailId ? state.openCluster.value : null
  const docKey = detailId ?? dockedIds?.join(' ') ?? null
  const myId = state.me.value?.id ?? null
  const seen = state.seenMap.value
  const openId = state.openThreadId.value
  const sheet = isSheet(innerWidth)
  useSheetViewport(listRef, sheet)
  const { stop, toggle } = useSheetDrag(listRef, {
    active: sheet,
    start: 'tall',
    onClose: () => state.closeList(true),
  })
  useLeave(listRef, () => !state.listOpen.value)

  useEffect(() => {
    const timer = setInterval(
      safe(() => setNow(Date.now())),
      TICK_MS,
    )
    return () => clearInterval(timer)
  }, [])

  useLayoutEffect(() => {
    raiseHost()
    if (!typingInField(listRef.current)) listRef.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (docKey) {
      if (!typingInField(listRef.current)) listRef.current?.focus({ preventScroll: true })
      return
    }
    if (scrollRef.current) scrollRef.current.scrollTop = savedScroll.current
  }, [docKey])

  const focusList = useRef(() => listRef.current?.focus({ preventScroll: true })).current
  const closeList = useRef(() => state.closeList(true)).current

  function openOnPage(id: string) {
    setWaiting(null)
    if (isSheet(innerWidth)) {
      state.keepList({ query, onlyMine, scroll: savedScroll.current })
      state.closeList(false)
    }
    state.openFromList(id, 'page')
  }

  useEffect(() => {
    if (waiting && cache.status(waiting) === 'pinned') openOnPage(waiting)
  })

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(
      safe(() => {
        if (cache.status(waiting) === 'pinned') {
          openOnPage(waiting)
          return
        }
        setWaiting(null)
        state.openFromList(waiting, 'hidden')
      }),
      SCROLL_WAIT_MS,
    )
    return () => clearTimeout(timer)
  }, [waiting])

  function choose(thread: ThreadSummary, place: AnchorStatus) {
    savedScroll.current = scrollRef.current?.scrollTop ?? 0
    const where = rowAction(place, {
      resolved: thread.status === 'resolved',
      sheet: isSheet(innerWidth),
    })
    if (where !== 'page') {
      setWaiting(null)
      state.openFromList(thread.id, where)
      return
    }
    revealPin(cache, thread)
    if (place === 'clipped') setWaiting(thread.id)
    else openOnPage(thread.id)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || composing(event)) return
    if (cancelRef.current?.()) {
      event.preventDefault()
      return
    }
    if (state.escape()) event.preventDefault()
  }

  const threads = state.threads.value
  const path = state.path.value
  const currentState = state.stateKey.value
  const view = useMemo(() => {
    const options = { query, onlyMine, myId }
    const filtered = filterThreads(threads, { ...options, status })
    const { rows, more } = newestRows(filtered)
    const placeOf = new Map(threads.map((t) => [t.id, cache.status(t.id)]))
    const groups = groupThreads(rows, {
      path,
      stateKey: currentState,
      resolved: (t) => placeOf.get(t.id) ?? cache.status(t.id),
    })
    const counts: Record<ListStatus, number> = {
      open:
        status === 'open'
          ? filtered.length
          : filterThreads(threads, { ...options, status: 'open' }).length,
      resolved:
        status === 'resolved'
          ? filtered.length
          : filterThreads(threads, { ...options, status: 'resolved' }).length,
    }
    return { rows, more, groups, counts, placeOf }
  }, [threads, query, status, onlyMine, myId, places, path, currentState])
  const { rows, more, groups, counts, placeOf } = view
  const empty = rows.length === 0

  const row = (thread: ThreadSummary, place: RowPlace) => {
    return (
      <li key={thread.id}>
        <ThreadRow
          thread={thread}
          now={now}
          unread={isUnread(thread, seen, myId, openId)}
          open={thread.id === openId}
          place={place}
          reviewCode={state.reviewCode.value}
          onChoose={
            place === 'other' || place === 'state' ? undefined : () => choose(thread, place)
          }
        />
      </li>
    )
  }

  const body = useMemo(
    () =>
      empty ? (
        <p class="empty">{emptyText(query, onlyMine, status)}</p>
      ) : (
        <>
          {groups.here.length > 0 && (
            <Group>{groups.here.map((t) => row(t, placeOf.get(t.id) ?? cache.status(t.id)))}</Group>
          )}
          {groups.notOnScreen.length > 0 && (
            <Group title="Not on screen">{groups.notOnScreen.map((t) => row(t, 'missing'))}</Group>
          )}
          {groups.otherStates.length > 0 && (
            <Group title="Other states">{groups.otherStates.map((t) => row(t, 'state'))}</Group>
          )}
          {groups.otherPages.length > 0 && (
            <Group title="Other pages">{groups.otherPages.map((t) => row(t, 'other'))}</Group>
          )}
          {more && <p class="meta cap">{`Showing the newest ${MAX_ROWS}`}</p>}
        </>
      ),
    [view, seen, openId, now],
  )

  return (
    <div
      ref={listRef}
      class={sheet ? 'list sheet' : 'list'}
      role="dialog"
      aria-label="Comments"
      data-stop={stop}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {sheet && <SheetGrip stop={stop} onToggle={toggle} />}
      {detailId ? (
        <ThreadView
          key={detailId}
          state={state}
          threadId={detailId}
          now={now}
          focusCard={focusList}
          cancelRef={cancelRef}
          onBack={() => state.backToList()}
          onClose={closeList}
          sheet={sheet}
          lead={
            docked === 'hidden' ? (
              <p class="meta note">This element is hidden right now.</p>
            ) : undefined
          }
        />
      ) : dockedIds ? (
        <ListView
          key={docKey}
          state={state}
          ids={dockedIds}
          now={now}
          onBack={() => state.backToList()}
          onClose={closeList}
          onOpen={(id) => state.openFromList(id, 'sheet')}
        />
      ) : (
        <>
          {sheet ? (
            <PhoneHead
              state={state}
              counts={counts}
              query={query}
              setQuery={setQuery}
              onlyMine={onlyMine}
              setOnlyMine={setOnlyMine}
              onClose={closeList}
              menuCancel={cancelRef}
            />
          ) : (
            <div class="list-head">
              <div class="list-title-row">
                <span class="list-title">Comments</span>
              </div>
              <SearchField query={query} setQuery={setQuery} />
              <div class="list-controls">
                <StatusControl state={state} counts={counts} />
                <OnlyMine on={onlyMine} setOn={setOnlyMine} />
              </div>
              <span class="list-close">
                <CloseButton onClose={closeList} />
              </span>
            </div>
          )}
          <div class="list-scroll" ref={scrollRef} data-tack-scroll onScroll={fadeTop}>
            {body}
          </div>
          {!sheet && <AccountRow state={state} />}
        </>
      )}
    </div>
  )
}
