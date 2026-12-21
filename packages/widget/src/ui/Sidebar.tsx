import type { ThreadSummary } from '@stet/shared'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { Avatar } from '../people'
import { type Docked, type ListStatus, pageUrlFor, type State } from '../state'
import { safeHref } from '../thread'
import { relativeTime } from '../time'
import type { AnchorStatus } from '../track'
import { currentPath } from './Pins'
import { composing, ThreadView, TICK_MS } from './ThreadCard'

export const MAX_ROWS = 200
const QUOTE_MAX = 120
const SCROLL_WAIT_MS = 1000

type ListCache = { element(id: string): Element | null; status(id: string): AnchorStatus }

export type Groups = {
  here: ThreadSummary[]
  notOnScreen: ThreadSummary[]
  otherPages: ThreadSummary[]
}

function byNewest(a: ThreadSummary, b: ThreadSummary): number {
  return b.lastActivityAt - a.lastActivityAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function groupThreads(
  threads: ThreadSummary[],
  ctx: { path: string; resolved: (t: ThreadSummary) => AnchorStatus },
): Groups {
  const groups: Groups = { here: [], notOnScreen: [], otherPages: [] }
  for (const t of [...threads].sort(byNewest)) {
    if (t.pagePath !== ctx.path) groups.otherPages.push(t)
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
    return [t.element.text, t.createdBy.name, t.pagePath].some((field) =>
      field.toLowerCase().includes(query),
    )
  })
}

export function isUnread(
  t: ThreadSummary,
  seen: Record<string, number>,
  myId: string | null,
): boolean {
  if (myId !== null && t.createdBy.id === myId && t.commentCount === 1) return false
  const at = seen[t.id]
  return typeof at !== 'number' || at < t.lastActivityAt
}

export function newestRows(
  threads: ThreadSummary[],
  max = MAX_ROWS,
): { rows: ThreadSummary[]; more: boolean } {
  if (threads.length <= max) return { rows: threads, more: false }
  return { rows: [...threads].sort(byNewest).slice(0, max), more: true }
}

export function elementTag(selector: string): string {
  const steps = selector.trim().split(/\s*>\s*|\s+/)
  const last = steps[steps.length - 1] ?? ''
  return /^[a-z][a-z0-9-]*/i.exec(last)?.[0].toLowerCase() ?? 'element'
}

export function quoteFor(t: ThreadSummary): { text: string; isTag: boolean } {
  const line = t.element.text.replace(/\s+/g, ' ').trim()
  if (!line) return { text: elementTag(t.anchor.selector), isTag: true }
  const chars = Array.from(line)
  return {
    text: chars.length > QUOTE_MAX ? `${chars.slice(0, QUOTE_MAX).join('')}…` : line,
    isTag: false,
  }
}

export function pageLabel(t: ThreadSummary, origin: string): string {
  try {
    const url = new URL(t.pageUrl)
    return url.origin === origin ? t.pagePath : `${url.host}${t.pagePath}`
  } catch {
    return t.pagePath
  }
}

export function variantHref(pageUrl: string, currentHref: string): string | null {
  const href = safeHref(pageUrl)
  if (!href) return null
  try {
    const saved = new URL(href)
    const here = new URL(currentHref)
    const samePage =
      saved.origin === here.origin && saved.pathname === here.pathname && saved.hash === here.hash
    return samePage && saved.search !== here.search ? href : null
  } catch {
    return null
  }
}

export type RowOpen = 'page' | Exclude<Docked, null>

export function rowAction(
  place: AnchorStatus,
  opts: { resolved: boolean; sheet: boolean },
): RowOpen {
  if (place === 'hidden' || place === 'missing') return place
  if (opts.resolved && opts.sheet) return 'sheet'
  return 'page'
}

export function rowLabel(
  t: ThreadSummary,
  now: number,
  opts: { unread: boolean; otherPage: boolean; origin: string },
): string {
  const quote = quoteFor(t)
  return [
    t.createdBy.name,
    relativeTime(t.lastActivityAt, now),
    quote.isTag ? quote.text : `"${quote.text}"`,
    t.commentCount > 1 ? `${t.commentCount} comments` : null,
    t.size,
    opts.otherPage ? pageLabel(t, opts.origin) : null,
    opts.unread ? 'unread' : null,
  ]
    .filter((part) => part !== null)
    .join(', ')
}

function CountIcon() {
  return (
    <svg class="count-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4.5 14.5 3 17V5.5A2.5 2.5 0 0 1 5.5 3h9A2.5 2.5 0 0 1 17 5.5v6.5a2.5 2.5 0 0 1-2.5 2.5h-10Z" />
    </svg>
  )
}

export type RowPlace = AnchorStatus | 'other'

export function ThreadRow({
  thread,
  now,
  unread,
  place,
  origin = location.origin,
  onChoose,
}: {
  thread: ThreadSummary
  now: number
  unread: boolean
  place: RowPlace
  origin?: string
  onChoose?: () => void
}) {
  const other = place === 'other'
  const quote = quoteFor(thread)
  const content = (
    <>
      {unread && <span class="dot" aria-hidden="true" />}
      <span class="row-top">
        <Avatar person={thread.createdBy} />
        <span class="name">{thread.createdBy.name}</span>
        <span class="meta">{relativeTime(thread.lastActivityAt, now)}</span>
        <span class="row-side meta">
          {thread.commentCount > 1 && (
            <span class="row-count">
              <CountIcon />
              {thread.commentCount}
            </span>
          )}
          <span>{thread.size}</span>
        </span>
      </span>
      <span class={quote.isTag ? 'quote tag' : 'quote'}>{quote.text}</span>
      {other && <span class="row-path meta">{pageLabel(thread, origin)}</span>}
    </>
  )
  if (other) {
    const href = safeHref(thread.pageUrl)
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
        aria-label={rowLabel(thread, now, { unread, otherPage: true, origin })}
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
      aria-label={rowLabel(thread, now, { unread, otherPage: false, origin })}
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

function StatusControl({ state }: { state: State }) {
  const current = state.listStatus.value
  return (
    <div class="segmented" role="radiogroup" aria-label="Status">
      {STATUSES.map((s) => (
        <label key={s.value} class="segment">
          <input
            type="radio"
            name="stet-list-status"
            value={s.value}
            checked={current === s.value}
            onChange={() => state.setListStatus(s.value)}
          />
          {s.label}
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
  const detail = detailId ? state.threads.value.find((t) => t.id === detailId) : undefined
  const myId = state.me.value?.id ?? null
  const seen = state.seenMap.value

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  useLayoutEffect(() => {
    raiseHost()
    if (!typingInField(listRef.current)) listRef.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (detailId) {
      if (!typingInField(listRef.current)) listRef.current?.focus({ preventScroll: true })
      return
    }
    if (scrollRef.current) scrollRef.current.scrollTop = savedScroll.current
  }, [detailId])

  const focusList = useRef(() => listRef.current?.focus({ preventScroll: true })).current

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
    const timer = setTimeout(() => openOnPage(waiting), SCROLL_WAIT_MS)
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
    if (event.key !== 'Escape' || composing(event)) return
    if (detailId && cancelRef.current?.()) {
      event.preventDefault()
      return
    }
    if (state.escape()) event.preventDefault()
  }

  const filtered = filterThreads(state.threads.value, { query, status, onlyMine, myId })
  const { rows, more } = newestRows(filtered)
  const groups = groupThreads(rows, { path: currentPath(), resolved: (t) => cache.status(t.id) })
  const empty = rows.length === 0
  const detailQuote = detail ? quoteFor(detail) : null

  const here = pageUrlFor(location.href)
  const row = (thread: ThreadSummary, place: RowPlace) => {
    const variant = place === 'missing' ? variantHref(thread.pageUrl, here) : null
    return (
      <li key={thread.id}>
        <ThreadRow
          thread={thread}
          now={now}
          unread={isUnread(thread, seen, myId)}
          place={place}
          onChoose={place === 'other' ? undefined : () => choose(thread, place)}
        />
        {variant && (
          <a class="variant-link" href={variant}>
            Open where it was made
          </a>
        )}
      </li>
    )
  }

  return (
    <div
      ref={listRef}
      class={isSheet(innerWidth) ? 'list sheet' : 'list'}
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
          lead={
            <div class="list-lead">
              {detailQuote && (
                <span class={detailQuote.isTag ? 'quote tag' : 'quote'}>{detailQuote.text}</span>
              )}
              {docked === 'hidden' && <p class="meta note">This element is hidden right now.</p>}
            </div>
          }
        />
      ) : (
        <>
          <div class="list-head">
            <input
              class="field search"
              type="text"
              aria-label="Search comments"
              placeholder="Search"
              autocomplete="off"
              value={query}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
            <div class="list-controls">
              <StatusControl state={state} />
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
          </div>
          <div class="list-scroll" ref={scrollRef}>
            {empty ? (
              <p class="empty">{emptyText(query, onlyMine, status)}</p>
            ) : (
              <>
                {groups.here.length > 0 && (
                  <Group>{groups.here.map((t) => row(t, cache.status(t.id)))}</Group>
                )}
                {groups.notOnScreen.length > 0 && (
                  <Group title="Not on screen">
                    {groups.notOnScreen.map((t) => row(t, 'missing'))}
                  </Group>
                )}
                {groups.otherPages.length > 0 && (
                  <Group title="Other pages">{groups.otherPages.map((t) => row(t, 'other'))}</Group>
                )}
                {more && <p class="meta cap">{`Showing the newest ${MAX_ROWS}`}</p>}
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
