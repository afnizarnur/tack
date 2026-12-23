import type { CommentPreview, ThreadSummary } from '@tack/shared'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { Avatar, PersonName } from '../people'
import type { Docked, ListStatus, State } from '../state'
import { stateKey } from '../state-key'
import { safe } from '../sync'
import { excerpt, safeHref } from '../thread'

import { relativeTime } from '../time'
import type { AnchorStatus } from '../track'
import { isUnread } from '../unread'
import { CloseButton } from './CloseButton'
import { NameRow } from './NameRow'
import { useSheetViewport } from './sheet'
import { composing, ListView, ThreadView, TICK_MS } from './ThreadCard'

export const MAX_ROWS = 200
const SCROLL_WAIT_MS = 1000

type ListCache = { element(id: string): Element | null; status(id: string): AnchorStatus }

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

function otherPageHref(pageUrl: string, origin: string, reviewCode: string): string | null {
  const href = safeHref(pageUrl)
  if (!href || !reviewCode) return href
  try {
    const url = new URL(href)
    if (url.origin === origin) return href
    const review = `review=${encodeURIComponent(reviewCode)}`
    url.search = url.search ? `${url.search}&${review}` : `?${review}`
    return url.href
  } catch {
    return href
  }
}

export function stateHref(pageUrl: string, currentHref: string): string | null {
  const href = safeHref(pageUrl)
  if (!href) return null
  const { pathname, search, hash } = new URL(href)
  return `${new URL(currentHref).origin}${pathname}${search}${hash}`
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
      <path d="M3.5 2.75h9a1.25 1.25 0 0 1 1.25 1.25v6a1.25 1.25 0 0 1-1.25 1.25H8.25L5 13.25v-2H3.5A1.25 1.25 0 0 1 2.25 10V4A1.25 1.25 0 0 1 3.5 2.75Z" />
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
  onChoose,
}: {
  thread: ThreadSummary
  now: number
  unread: boolean
  place: RowPlace
  origin?: string
  reviewCode?: string
  onChoose?: () => void
}) {
  const away = place === 'other' || place === 'state'
  const where = place === 'state' ? stateLabel(thread) : pageLabel(thread, origin)
  const reply = latestReply(thread)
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
            {`: ${excerpt(reply.body, ROW_TEXT_MAX)}`}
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
    const href =
      place === 'state'
        ? stateHref(thread.pageUrl, location.href)
        : otherPageHref(thread.pageUrl, origin, reviewCode)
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
      data-thread={thread.id}
      aria-label={rowLabel(thread, now, { unread, where: null })}
      onClick={onChoose}
    >
      {content}
    </button>
  )
}

function prefersReducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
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

export function Sidebar({ state, cache }: { state: State; cache: ListCache }) {
  const [query, setQuery] = useState('')
  const [onlyMine, setOnlyMine] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [waiting, setWaiting] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const savedScroll = useRef(0)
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
    if (isSheet(innerWidth)) state.closeList(false)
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
    cache.element(thread.id)?.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
    if (place === 'clipped') setWaiting(thread.id)
    else openOnPage(thread.id)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || composing(event)) return
    if (detailId && cancelRef.current?.()) {
      event.preventDefault()
      return
    }
    if (state.escape()) event.preventDefault()
  }

  const threads = state.threads.value
  const places = threads.map((t) => cache.status(t.id))
  const placeKey = places.join(' ')
  const path = state.path.value
  const currentState = state.stateKey.value
  const view = useMemo(() => {
    const options = { query, onlyMine, myId }
    const filtered = filterThreads(threads, { ...options, status })
    const { rows, more } = newestRows(filtered)
    const placeOf = new Map(threads.map((t, i) => [t.id, places[i]]))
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
  }, [threads, query, status, onlyMine, myId, placeKey, path, currentState])
  const { rows, more, groups, counts, placeOf } = view
  const empty = rows.length === 0

  const row = (thread: ThreadSummary, place: RowPlace) => {
    return (
      <li key={thread.id}>
        <ThreadRow
          thread={thread}
          now={now}
          unread={isUnread(thread, seen, myId, openId)}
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
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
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
          titleClass="list-lead"
          tag={cache.element(detailId)?.localName}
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
          <div class="list-head">
            <div class="list-title-row">
              <span class="list-title">Comments</span>
            </div>
            <div class="search-wrap">
              <SearchIcon />
              <input
                class="field search"
                type="text"
                aria-label="Search comments"
                placeholder="Search comments"
                autocomplete="off"
                value={query}
                onInput={(event) => setQuery(event.currentTarget.value)}
              />
            </div>
            <div class="list-controls">
              <StatusControl state={state} counts={counts} />
              <button
                type="button"
                class="switch"
                role="switch"
                aria-checked={onlyMine}
                onClick={() => setOnlyMine(!onlyMine)}
              >
                Only mine
                <span class="track" aria-hidden="true">
                  <span class="thumb" />
                </span>
              </button>
            </div>
            <span class="list-close">
              <CloseButton onClose={closeList} />
            </span>
          </div>
          <div class="list-scroll" ref={scrollRef} data-tack-scroll>
            {body}
          </div>
          {state.name.value !== null && <NameRow state={state} name={state.name.value} />}
        </>
      )}
    </div>
  )
}
