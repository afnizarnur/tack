import type { Comment, ReactionEmoji, ReactionSummary } from '@tack/shared'
import { REACTIONS } from '@tack/shared/reaction-list'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { resolveAnchor } from '../anchor/resolve'
import { draftFor } from '../drafts'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { commentLink, stateHref } from '../link'
import { stepFrom } from '../order'
import { Avatar, PersonName } from '../people'
import { cardOrigin, placeCard, type Rect } from '../place'
import { BLOCKED, type State, validBody } from '../state'
import { safe } from '../sync'
import { bodyParts, excerpt, reactionNames, resolvedLine } from '../thread'
import { relativeTime } from '../time'
import { touchActive } from '../touch'
import { type Cluster, type PagePoint, pinPoint } from '../track'
import { CloseButton } from './CloseButton'
import { canFocus, inComment, useFocusKeeper } from './focus'
import { ENTER_KEY, KeyHint, sendKeys } from './Keys'
import { memo } from './memo'
import type { AnchorCache } from './Pins'
import { revealPin } from './reveal'
import { SignInFoot } from './SignIn'
import { revealAboveSheet, useSheetViewport } from './sheet'
import { Tip } from './Tooltip'

type Target = { point: { x: number; y: number }; rect: Rect }

export const TICK_MS = 60_000
const NO_IDS: string[] = []

export function composing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229
}

function Icon({ children, class: className }: { children: ComponentChildren; class?: string }) {
  return (
    <svg class={className} viewBox="0 0 16 16" aria-hidden="true">
      {children}
    </svg>
  )
}

const dot = (cx: number) => <circle cx={cx} cy="8" r="1" fill="currentColor" stroke="none" />

const ICONS = {
  check: (
    <>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M5.75 8.1 7.3 9.65l2.95-3.15" />
    </>
  ),
  reopen: <path d="M3.25 8a4.75 4.75 0 1 0 1.4-3.36M3.25 2.75v2.5h2.5" />,
  more: (
    <>
      {dot(3.75)}
      {dot(8)}
      {dot(12.25)}
    </>
  ),
  up: <path d="M3.5 10 8 5.5l4.5 4.5" />,
  down: <path d="M3.5 6 8 10.5 12.5 6" />,
  back: <path d="M10 3.5 5.5 8l4.5 4.5" />,
  send: <path d="M8 12.75v-9.5M4.25 7 8 3.25 11.75 7" />,
  smile: (
    <>
      <path d="M13.7 7.25A5.75 5.75 0 1 1 8.75 2.3" />
      <path d="M5.9 9.6c.5.65 1.25 1.05 2.1 1.05s1.6-.4 2.1-1.05M6 6.6v.05M9.9 6.6v.05M12.25 1.5v4M10.25 3.5h4" />
    </>
  ),
  pencil: <path d="m10.25 2.75 3 3-7.5 7.5h-3v-3l7.5-7.5ZM8.75 4.25l3 3" />,
  block: (
    <>
      <circle cx="8" cy="8" r="5.75" />
      <path d="m3.95 3.95 8.1 8.1" />
    </>
  ),
  trash: (
    <path d="M2.75 4.5h10.5M6.25 4.5V3h3.5v1.5M4 4.5l.55 8.1a1 1 0 0 0 1 .9h4.9a1 1 0 0 0 1-.9L12 4.5" />
  ),
}

function widthBeside(card: HTMLElement): number {
  const list = (card.getRootNode() as ParentNode).querySelector?.('.list')
  if (!list || isSheet(innerWidth)) return innerWidth
  return Math.min(innerWidth, list.getBoundingClientRect().left)
}

function union(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  const left = Math.min(...rects.map((r) => r.left))
  const top = Math.min(...rects.map((r) => r.top))
  const right = Math.max(...rects.map((r) => r.left + r.width))
  const bottom = Math.max(...rects.map((r) => r.top + r.height))
  return { left, top, width: right - left, height: bottom - top }
}

function useOwnElement(
  state: State,
  id: string | null,
  structure: number,
  cached: Element | null,
): Element | null {
  const thread =
    (id && state.threads.value.find((t) => t.id === id)) ||
    (state.openDetail.value?.id === id ? state.openDetail.value : null)
  const anchor = thread ? thread.anchor : null
  const ref = useRef<{ key: string; el: Element | null } | null>(null)
  if (cached) return cached
  if (!id || !anchor) return null
  const key = `${id} ${structure}`
  const known = ref.current
  if (!known || known.key !== key || (known.el && !known.el.isConnected)) {
    let el: Element | null = null
    try {
      el = resolveAnchor(anchor, document)
    } catch {}
    ref.current = { key, el }
  }
  return ref.current?.el ?? null
}

function targetFor(
  state: State,
  clusters: Cluster[],
  elementFor: (id: string) => Element | null,
): Target | null {
  const id = state.openThreadId.value
  const ids = id ? [id] : (state.openCluster.value ?? [])
  const cluster = clusters.find((c) => c.ids.some((other) => ids.includes(other)))
  const rects = ids.flatMap((other) => {
    const el = elementFor(other)
    return el ? [el.getBoundingClientRect()] : []
  })
  const rect = union(rects)
  if (cluster)
    return {
      point: { x: cluster.x, y: cluster.y },
      rect: rect ?? { left: cluster.x, top: cluster.y, width: 0, height: 0 },
    }
  if (!id) return null
  const el = elementFor(id)
  const anchor =
    state.threads.value.find((t) => t.id === id)?.anchor ?? state.openDetail.value?.anchor
  if (!el || !anchor) return null
  const point = pinPoint(anchor, el)
  if (!point.visible) return null
  return { point, rect: el.getBoundingClientRect() }
}

function useResized(ref: { current: HTMLElement | null }) {
  const [, setSize] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver !== 'function') return
    let last = -1
    const observer = new ResizeObserver(
      safe(() => {
        const height = el.offsetHeight
        if (height === last) return
        last = height
        setSize(height)
      }),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
}

export function ThreadCard({
  state,
  clusters,
  cache,
  structure,
  points,
}: {
  state: State
  clusters: Cluster[]
  cache: AnchorCache
  structure: number
  points: PagePoint[]
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<(() => boolean) | null>(null)
  const last = useRef<Target | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const openId = state.openThreadId.value
  const cluster = state.openCluster.value
  const own = useOwnElement(state, openId, structure, openId ? cache.element(openId) : null)
  const elementFor = (id: string) => (id === openId ? own : cache.element(id))
  const target = targetFor(state, clusters, elementFor)
  if (target) last.current = target
  const view = openId ? `thread ${openId}` : `list ${cluster?.join(' ') ?? ''}`
  const sheet = isSheet(innerWidth)
  useResized(cardRef)
  useSheetViewport(cardRef, sheet)

  useEffect(() => {
    const timer = setInterval(
      safe(() => setNow(Date.now())),
      TICK_MS,
    )
    return () => clearInterval(timer)
  }, [])

  const focusKey = state.cardFocus.value

  useLayoutEffect(() => {
    raiseHost()
    if (sheet) revealAboveSheet(openId ? own : null, cardRef.current)
  }, [view])

  useLayoutEffect(() => {
    if (canFocus(cardRef.current)) cardRef.current?.focus({ preventScroll: true })
  }, [focusKey])

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    if (sheet) {
      card.style.removeProperty('left')
      card.style.removeProperty('top')
      return
    }
    const at = last.current ?? {
      point: { x: innerWidth - 16, y: 16 },
      rect: { left: innerWidth - 16, top: 16, width: 0, height: 0 },
    }
    const placement = placeCard(
      at.rect,
      at.point,
      { width: card.offsetWidth, height: card.offsetHeight },
      { width: widthBeside(card), height: innerHeight },
    )
    card.style.left = `${placement.x}px`
    card.style.top = `${placement.y}px`
    card.style.transformOrigin = cardOrigin(placement, at.point)
    card.dataset.side = placement.side
    card.dataset.enter ??= placement.side
  })

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || composing(event)) return
    event.preventDefault()
    if (cancelRef.current?.()) return
    state.close()
  }

  function step(by: 1 | -1) {
    const next = openId && stepFrom(points, openId, by)
    const thread = state.threads.value.find((t) => t.id === next)
    if (!thread) return
    if (cache.status(thread.id) === 'clipped') {
      state.goTo(thread.id)
      return
    }
    if (!sheet || !cache.element(thread.id)) revealPin(cache, thread, true)
    state.openFromList(thread.id, 'page')
  }

  const focusCard = useRef(() => {
    if (canFocus(cardRef.current)) cardRef.current?.focus({ preventScroll: true })
  }).current

  return (
    <div
      ref={cardRef}
      class={sheet ? 'card thread sheet' : 'card thread'}
      role="dialog"
      aria-label="Comment thread"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {openId ? (
        <ThreadView
          key={openId}
          state={state}
          threadId={openId}
          now={now}
          focusCard={focusCard}
          cancelRef={cancelRef}
          onClose={state.close}
          onStep={openId && stepFrom(points, openId, 1) ? step : undefined}
        />
      ) : (
        <ListView
          state={state}
          ids={cluster ?? NO_IDS}
          now={now}
          onClose={state.close}
          onOpen={state.open}
        />
      )}
    </div>
  )
}

export const ListView = memo(function ListView({
  state,
  ids,
  now,
  onBack,
  onClose,
  onOpen,
}: {
  state: State
  ids: string[]
  now: number
  onBack?: () => void
  onClose: () => void
  onOpen: (id: string) => void
}) {
  const viewRef = useRef<HTMLUListElement>(null)
  useFocusKeeper(viewRef)
  const details = state.listDetails.value
  const failed = state.listFailed.value
  const summaries = ids.flatMap((id) => {
    const found = state.threads.value.find((t) => t.id === id)
    return found ? [found] : []
  })
  return (
    <>
      <div class="card-head">
        {onBack && (
          <Tip label="Back" side="bottom">
            <button type="button" class="icon" aria-label="Back" onClick={onBack}>
              <Icon>{ICONS.back}</Icon>
            </button>
          </Tip>
        )}
        <span class="title">
          {`${summaries.length} ${summaries.length === 1 ? 'comment' : 'comments'}`}
        </span>
        <span class="head-actions">
          <CloseButton onClose={onClose} />
        </span>
      </div>
      <ul class="thread-list" ref={viewRef} data-tack-scroll>
        {summaries.map((thread) => {
          const first = details[thread.id]?.comments[0]
          const failedHere = failed.includes(thread.id)
          const broken = !first && failedHere
          return (
            <li key={thread.id} class="thread-item">
              <button type="button" class="thread-row" onClick={() => onOpen(thread.id)}>
                <Avatar person={thread.createdBy} />
                <span class="row-text">
                  <span class="row-line">
                    <PersonName person={thread.createdBy} />
                    <span class="meta">{relativeTime(thread.createdAt, now)}</span>
                  </span>
                  <span class={broken ? 'row-excerpt meta' : 'row-excerpt'} dir="auto">
                    {first ? excerpt(first.body) : broken ? "Couldn't load" : '…'}
                  </span>
                </span>
              </button>
              {failedHere && (
                <button
                  type="button"
                  class="text small retry"
                  onClick={() => state.retryListItem(thread.id)}
                >
                  Retry
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
})

const COPIED_MS = 1200

function selectAll(field: HTMLInputElement | null) {
  if (!field) return
  field.focus({ preventScroll: true })
  field.select()
}

type Confirm =
  | { kind: 'comment'; id: string }
  | { kind: 'block'; id: string; email: string | null }
  | { kind: 'thread' }
  | null

export const ThreadView = memo(function ThreadView({
  state,
  threadId,
  now,
  focusCard,
  cancelRef,
  onBack,
  onClose,
  onStep,
  lead,
}: {
  state: State
  threadId: string
  now: number
  focusCard: () => void
  cancelRef: { current: (() => boolean) | null }
  onBack?: () => void
  onClose: () => void
  onStep?: (by: 1 | -1) => void
  lead?: ComponentChildren
}) {
  const detail = state.openDetail.value?.id === threadId ? state.openDetail.value : null
  const summary = state.threads.value.find((t) => t.id === threadId)
  const head = detail ?? summary
  const busy = state.threadBusy.value
  const error = state.threadError.value
  const me = state.me.value
  const blocked = !!me?.isBlocked
  const draft = draftFor(state.drafts.value, threadId)
  const reply = draft.reply
  const ids = detail?.comments.map((c) => c.id) ?? []
  const editing = draft.editing && ids.includes(draft.editing.commentId) ? draft.editing : null
  const [prompt, setPrompt] = useState<string | null>(null)
  const [rawConfirm, setConfirm] = useState<Confirm>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [shownLink, setShownLink] = useState<string | null>(null)
  const [rawPicker, setPickerFor] = useState<string | null>(null)
  const replyRef = useRef<HTMLTextAreaElement>(null)
  const replyBoxRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const { focusSoon, dropFocus, pick } = useFocusKeeper(viewRef)
  const replyField = (view: HTMLElement) => view.querySelector<HTMLElement>('.reply-field')
  const moreButton = (view: HTMLElement) => view.querySelector<HTMLElement>('[aria-label="More"]')
  const scrollRef = useRef<HTMLDivElement>(null)
  const shown = useRef<string[] | null>(null)
  const confirm =
    rawConfirm && rawConfirm.kind !== 'thread' && !ids.includes(rawConfirm.id) ? null : rawConfirm
  const pickerFor = rawPicker && ids.includes(rawPicker) ? rawPicker : null
  const owner = !!me?.isOwner
  const creator = !!head && !blocked && (owner || head.createdBy.id === me?.id)
  const resolved = head?.status === 'resolved'
  const resolvedText = head ? resolvedLine(head, now) : null
  const onlyComment = ids.length === 1
  const lastId = ids[ids.length - 1] ?? null

  useLayoutEffect(() => {
    if (!detail) return
    const before = shown.current
    shown.current = ids
    const appended = !before || (lastId !== null && !before.includes(lastId))
    const scroller = scrollRef.current
    if (appended && scroller) scroller.scrollTop = scroller.scrollHeight
  }, [lastId, !!detail])

  useLayoutEffect(() => {
    const cancel = () => {
      if (editing) state.setEditing(threadId, null)
      else if (confirm) setConfirm(null)
      else if (pickerFor) {
        setPickerFor(null)
        scrollRef.current
          ?.querySelector<HTMLElement>(`[data-comment="${CSS.escape(pickerFor)}"] .add-reaction`)
          ?.focus({ preventScroll: true })
        return true
      } else if (menuOpen) {
        setMenuOpen(false)
        focusSoon(moreButton)
        return true
      } else return false
      focusCard()
      return true
    }
    cancelRef.current = cancel
    return () => {
      if (cancelRef.current === cancel) cancelRef.current = null
    }
  })

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(
      safe(() => {
        setCopied(false)
        setMenuOpen(false)
        focusSoon(moreButton)
      }),
      COPIED_MS,
    )
    return () => clearTimeout(timer)
  }, [copied])

  async function copyLink() {
    if (!head) return
    const here = stateHref(head.pageUrl, location.href)
    const link = here && commentLink(here, threadId, state.reviewCode.value)
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setMenuOpen(false)
      setShownLink(link)
    }
  }

  function mustSignIn(text: string): boolean {
    if (me) return false
    setPrompt(text)
    focusSoon((view) => view.querySelector<HTMLElement>('.google'))
    return true
  }

  function changeStatus() {
    if (mustSignIn(resolved ? 'Sign in to reopen this.' : 'Sign in to resolve this.')) return
    void (resolved ? state.reopen() : state.resolve())
  }

  function place() {
    setMenuOpen(false)
    if (!mustSignIn('Sign in to move this pin.')) state.startPlacing(threadId)
  }

  async function askToBlock(comment: Comment) {
    setConfirm({ kind: 'block', id: comment.id, email: null })
    focusSoon((view) => inComment(view, comment.id, '.confirm .text'))
    const email = await state.emailOf(comment.author.id)
    setConfirm((now) =>
      now?.kind !== 'block' || now.id !== comment.id ? now : email ? { ...now, email } : null,
    )
  }

  function send() {
    if (busy || !validBody(reply)) return
    if (!me) {
      viewRef.current?.querySelector<HTMLElement>('.google')?.focus({ preventScroll: true })
      return
    }
    focusSoon(replyField, true)
    void state.reply(reply).then(
      safe((ok: boolean) => {
        if (!ok) dropFocus()
      }),
    )
  }

  function react(comment: Comment, emoji: ReactionEmoji, keyboard = false) {
    setPickerFor(null)
    if (blocked || mustSignIn('Sign in to react.')) return
    const on = !comment.reactions.find((r) => r.emoji === emoji)?.mine
    pick.current = { emoji, keyboard, on }
    void state.react(comment.id, emoji)
  }

  useEffect(() => {
    const box = replyBoxRef.current
    if (!box) return
    const onClick = safe((event: MouseEvent) => {
      if ((event.target as Element).closest('button, textarea')) return
      replyRef.current?.focus({ preventScroll: true })
    })
    box.addEventListener('click', onClick)
    return () => box.removeEventListener('click', onClick)
  }, [])

  const menuId = `more-${threadId}`
  const statusLabel = resolved ? 'Reopen' : 'Resolve'

  return (
    <div class="thread-view" ref={viewRef}>
      <div class="card-head">
        {(onBack || state.openCluster.value) && (
          <Tip label="Back" side="bottom">
            <button
              type="button"
              class="icon"
              aria-label="Back"
              onClick={() => (onBack ? onBack() : state.back())}
            >
              <Icon>{ICONS.back}</Icon>
            </button>
          </Tip>
        )}
        {onStep && (
          <span class="head-steps">
            <Tip label="Previous comment" side="bottom">
              <button
                type="button"
                class="icon"
                aria-label="Previous comment"
                onClick={() => onStep(-1)}
              >
                <Icon>{ICONS.up}</Icon>
              </button>
            </Tip>
            <Tip label="Next comment" side="bottom">
              <button
                type="button"
                class="icon"
                aria-label="Next comment"
                onClick={() => onStep(1)}
              >
                <Icon>{ICONS.down}</Icon>
              </button>
            </Tip>
          </span>
        )}
        <span class="head-actions">
          {!blocked && (
            <Tip label={statusLabel} side="bottom">
              <button
                type="button"
                class="icon"
                aria-label={statusLabel}
                disabled={busy || !head}
                onClick={changeStatus}
              >
                <Icon>{resolved ? ICONS.reopen : ICONS.check}</Icon>
              </button>
            </Tip>
          )}
          {head && (
            <span class="menu-wrap">
              <Tip label="More" side="bottom">
                <button
                  type="button"
                  class="icon"
                  aria-label="More"
                  aria-expanded={menuOpen}
                  aria-controls={menuId}
                  onClick={() => setMenuOpen(!menuOpen)}
                >
                  <Icon>{ICONS.more}</Icon>
                </button>
              </Tip>
              {menuOpen && (
                <div class="menu" id={menuId}>
                  {!blocked && (
                    <button type="button" class="menu-item" onClick={place}>
                      Place on page
                    </button>
                  )}
                  <button type="button" class="menu-item" onClick={() => void copyLink()}>
                    <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
                  </button>
                  {creator && (
                    <button
                      type="button"
                      class="menu-item danger"
                      onClick={() => {
                        setMenuOpen(false)
                        setConfirm({ kind: 'thread' })
                        focusSoon((view) =>
                          view.querySelector<HTMLElement>(':scope > .confirm .text'),
                        )
                      }}
                    >
                      Delete thread
                    </button>
                  )}
                </div>
              )}
            </span>
          )}
          <CloseButton onClose={onClose} />
        </span>
      </div>
      {confirm?.kind === 'thread' && (
        <ConfirmRow
          text="Delete this thread?"
          busy={busy}
          onCancel={() => {
            setConfirm(null)
            focusSoon(moreButton)
          }}
          onConfirm={() => void state.deleteThread()}
        />
      )}
      {shownLink && (
        <div class="link-row">
          <input
            class="field"
            type="text"
            readOnly
            aria-label="Link to this comment"
            value={shownLink}
            ref={selectAll}
          />
        </div>
      )}
      {lead}
      <div class="thread-scroll" ref={scrollRef} aria-busy={!detail} data-tack-scroll>
        {detail?.comments.map((comment) => (
          <CommentRow
            key={comment.id}
            comment={comment}
            now={now}
            busy={busy}
            editing={editing?.commentId === comment.id ? editing.text : null}
            confirming={confirm?.kind === 'comment' && confirm.id === comment.id}
            blockEmail={
              confirm?.kind === 'block' && confirm.id === comment.id ? confirm.email : undefined
            }
            canDelete={owner || comment.mine}
            canBlock={owner && comment.author.signedIn && comment.author.id !== me?.id}
            confirmText={onlyComment ? 'Delete this thread?' : 'Delete this comment?'}
            locked={confirm !== null}
            pickerOpen={pickerFor === comment.id}
            readOnly={blocked}
            onEdit={() => {
              setConfirm(null)
              state.setEditing(threadId, { commentId: comment.id, text: comment.body })
            }}
            onEditText={(text) => state.setEditing(threadId, { commentId: comment.id, text })}
            onSave={async () => {
              if (!editing || !validBody(editing.text)) return
              if (mustSignIn('Sign in to save this edit.')) return
              const editButton = (view: HTMLElement) =>
                inComment(view, comment.id, '[aria-label="Edit"]')
              focusSoon(editButton, true)
              if (!(await state.editComment(comment.id, editing.text))) dropFocus()
            }}
            onCancelEdit={() => {
              state.setEditing(threadId, null)
              focusSoon((view) => inComment(view, comment.id, '[aria-label="Edit"]'))
            }}
            onDelete={() => {
              state.setEditing(threadId, null)
              setConfirm({ kind: 'comment', id: comment.id })
              focusSoon((view) => inComment(view, comment.id, '.confirm .text'))
            }}
            onCancelDelete={() => {
              setConfirm(null)
              focusSoon((view) => inComment(view, comment.id, '[aria-label="Delete"]'))
            }}
            onConfirmDelete={async () => {
              focusSoon(replyField, true)
              if (await state.deleteComment(comment.id)) setConfirm(null)
              else dropFocus()
            }}
            onBlock={() => void askToBlock(comment)}
            onConfirmBlock={async () => {
              focusSoon(replyField, true)
              if (await state.block(comment.author.id, comment.author.name)) setConfirm(null)
              else dropFocus()
            }}
            onTogglePicker={() => setPickerFor(pickerFor === comment.id ? null : comment.id)}
            onReact={(emoji, keyboard) => react(comment, emoji, keyboard)}
          />
        ))}
        {detail && resolvedText && <p class="resolved-line meta">{resolvedText}</p>}
      </div>
      <form
        class="reply"
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        <div class="reply-box" ref={replyBoxRef}>
          <textarea
            ref={replyRef}
            class="field reply-field"
            dir="auto"
            aria-label="Reply"
            aria-keyshortcuts="Enter"
            placeholder="Reply"
            rows={1}
            value={reply}
            onInput={(event) => state.setReply(threadId, event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || composing(event)) return
              event.preventDefault()
              send()
            }}
          />
          {me && (
            <div class="reply-row">
              {!touchActive.value && !blocked && <KeyHint keys={[ENTER_KEY]} text="to send" />}
              {blocked && <p class="signin-note">{BLOCKED}</p>}
              {!blocked && reply.trim() !== '' && (
                <Tip label="Send">
                  <button
                    type="submit"
                    class="send"
                    aria-label="Send"
                    disabled={busy || !validBody(reply)}
                    aria-busy={busy}
                  >
                    <Icon>{ICONS.send}</Icon>
                  </button>
                </Tip>
              )}
            </div>
          )}
        </div>
        {!me && <SignInFoot state={state} why={prompt} />}
        {error && error !== BLOCKED && (
          <p class="card-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  )
})

function ConfirmRow({
  text,
  action = 'Delete',
  busy,
  onCancel,
  onConfirm,
}: {
  text: string
  action?: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div class="confirm">
      <span>{text}</span>
      <span class="actions">
        <button type="button" class="text" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" class="primary" disabled={busy} onClick={onConfirm}>
          {action}
        </button>
      </span>
    </div>
  )
}

function Body({ text }: { text: string }) {
  const parts = useMemo(() => bodyParts(text), [text])
  return (
    <p class="comment-body" dir="auto">
      {parts.map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </p>
  )
}

type CommentRowProps = {
  comment: Comment
  now: number
  busy?: boolean
  editing?: string | null
  confirming?: boolean
  confirmText?: string
  locked?: boolean
  pickerOpen?: boolean
  readOnly?: boolean
  canDelete?: boolean
  canBlock?: boolean
  blockEmail?: string | null
  onBlock?: () => void
  onConfirmBlock?: () => void
  onEdit?: () => void
  onEditText?: (text: string) => void
  onSave?: () => void
  onCancelEdit?: () => void
  onDelete?: () => void
  onCancelDelete?: () => void
  onConfirmDelete?: () => void
  onTogglePicker?: () => void
  onReact?: (emoji: ReactionEmoji, keyboard?: boolean) => void
}

const noop = () => {}

export function CommentRow({
  comment,
  now,
  busy = false,
  editing = null,
  confirming = false,
  confirmText = 'Delete this comment?',
  locked = false,
  pickerOpen = false,
  readOnly = false,
  canDelete = comment.mine,
  canBlock = false,
  blockEmail,
  onBlock = noop,
  onConfirmBlock = noop,
  onEdit = noop,
  onEditText = noop,
  onSave = noop,
  onCancelEdit = noop,
  onDelete = noop,
  onCancelDelete = noop,
  onConfirmDelete = noop,
  onTogglePicker = noop,
  onReact = noop,
}: CommentRowProps) {
  const editRef = useRef<HTMLTextAreaElement>(null)
  const pickedByKeyboard = useRef(false)
  const isEditing = editing !== null
  const free = !readOnly && !isEditing && !confirming && !locked
  useLayoutEffect(() => {
    if (isEditing && canFocus(editRef.current)) editRef.current?.focus({ preventScroll: true })
  }, [isEditing])

  return (
    <article
      class={`comment${comment.mine ? ' own' : ''}${pickerOpen ? ' picking' : ''}`}
      data-comment={comment.id}
    >
      <Avatar person={comment.author} />
      <div class="comment-main">
        <div class="comment-head">
          <PersonName person={comment.author} />
          <span class="meta">{relativeTime(comment.createdAt, now)}</span>
          {comment.editedAt !== null && <span class="meta">edited</span>}
        </div>
        {isEditing ? (
          <form
            class="edit"
            onSubmit={(event) => {
              event.preventDefault()
              onSave()
            }}
          >
            <textarea
              ref={editRef}
              class="field"
              dir="auto"
              aria-label="Edit comment"
              rows={2}
              value={editing}
              onInput={(event) => onEditText(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  (event.metaKey || event.ctrlKey) &&
                  !composing(event)
                ) {
                  event.preventDefault()
                  onSave()
                }
              }}
            />
            <div class="actions">
              <KeyHint keys={sendKeys()} text="to save" />
              <button type="button" class="text" onClick={onCancelEdit}>
                Cancel
              </button>
              <button type="submit" class="primary" disabled={busy || !validBody(editing ?? '')}>
                Save
              </button>
            </div>
          </form>
        ) : (
          <Body text={comment.body} />
        )}
        {confirming && (
          <ConfirmRow
            text={confirmText}
            busy={busy}
            onCancel={onCancelDelete}
            onConfirm={onConfirmDelete}
          />
        )}
        {blockEmail !== undefined && (
          <ConfirmRow
            text={
              blockEmail
                ? `Block ${comment.author.name} (${blockEmail})? They can still read.`
                : `Block ${comment.author.name}?`
            }
            action="Block"
            busy={busy || !blockEmail}
            onCancel={onCancelDelete}
            onConfirm={onConfirmBlock}
          />
        )}
        <Reactions comment={comment} onReact={onReact} />
      </div>
      <div class="comment-tools">
        {!readOnly && (
          <Tip label="Add reaction">
            <button
              type="button"
              class="tool-btn add-reaction"
              aria-label="Add reaction"
              aria-expanded={pickerOpen}
              onClick={(event) => {
                pickedByKeyboard.current = event.detail === 0
                onTogglePicker()
              }}
            >
              <Icon>{ICONS.smile}</Icon>
            </button>
          </Tip>
        )}
        {free && comment.mine && (
          <Tip label="Edit">
            <button type="button" class="tool-btn" aria-label="Edit" onClick={onEdit}>
              <Icon>{ICONS.pencil}</Icon>
            </button>
          </Tip>
        )}
        {free && canBlock && (
          <Tip label="Block">
            <button
              type="button"
              class="tool-btn"
              aria-label={`Block ${comment.author.name}`}
              onClick={onBlock}
            >
              <Icon>{ICONS.block}</Icon>
            </button>
          </Tip>
        )}
        {free && canDelete && (
          <Tip label="Delete">
            <button type="button" class="tool-btn" aria-label="Delete" onClick={onDelete}>
              <Icon>{ICONS.trash}</Icon>
            </button>
          </Tip>
        )}
      </div>
      {pickerOpen && <EmojiPicker focusFirst={pickedByKeyboard.current} onReact={onReact} />}
    </article>
  )
}

function revealPicker(picker: HTMLElement) {
  const scroller = picker.closest('.thread-scroll')
  if (!scroller) return
  const area = scroller.getBoundingClientRect()
  const box = picker.getBoundingClientRect()
  if (box.bottom > area.bottom) scroller.scrollTop += box.bottom - area.bottom
}

function Reactions({
  comment,
  onReact,
}: {
  comment: Comment
  onReact: (emoji: ReactionEmoji) => void
}) {
  if (comment.reactions.length === 0) return null
  return (
    <div class="reactions">
      {comment.reactions.map((reaction) => (
        <Chip
          key={reaction.emoji}
          id={`tip-${comment.id}-${REACTIONS.indexOf(reaction.emoji)}`}
          reaction={reaction}
          onClick={() => onReact(reaction.emoji)}
        />
      ))}
    </div>
  )
}

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }

function EmojiPicker({
  focusFirst,
  onReact,
}: {
  focusFirst: boolean
  onReact: (emoji: ReactionEmoji, keyboard: boolean) => void
}) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const picker = ref.current
    if (!picker) return
    revealPicker(picker)
    if (focusFirst && canFocus(picker)) {
      picker.querySelector<HTMLElement>('.emoji')?.focus({ preventScroll: true })
    }
  }, [])

  function onKeyDown(event: KeyboardEvent) {
    const step = STEP[event.key]
    if (!step) return
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>('.emoji') ?? [])
    const at = buttons.indexOf(event.target as HTMLElement)
    if (at < 0) return
    event.preventDefault()
    buttons[(at + step + buttons.length) % buttons.length].focus({ preventScroll: true })
  }

  return (
    <span class="picker" role="toolbar" aria-label="Reactions" ref={ref} onKeyDown={onKeyDown}>
      {REACTIONS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          class="emoji"
          aria-label={emoji}
          onClick={(event) => onReact(emoji, event.detail === 0)}
        >
          {emoji}
        </button>
      ))}
    </span>
  )
}

function Chip({
  id,
  reaction,
  onClick,
}: {
  id: string
  reaction: ReactionSummary
  onClick: () => void
}) {
  const label = `${reaction.emoji} ${reaction.count}${reaction.mine ? ', you reacted' : ''}`
  return (
    <Tip id={id} label={reactionNames(reaction)}>
      <button
        type="button"
        class={reaction.mine ? 'chip mine' : 'chip'}
        aria-label={label}
        aria-describedby={id}
        onClick={onClick}
      >
        <span class="glyph" aria-hidden="true">
          {reaction.emoji}
        </span>
        <span aria-hidden="true">{reaction.count}</span>
      </button>
    </Tip>
  )
}
