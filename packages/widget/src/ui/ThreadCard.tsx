import type { Comment, ReactionEmoji, ReactionSummary } from '@tack/shared'
import { REACTIONS } from '@tack/shared/reaction-list'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { resolveAnchor } from '../anchor/resolve'
import { draftFor } from '../drafts'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { commentLink, stateHref } from '../link'
import { validName } from '../name'
import { stepFrom } from '../order'
import { Avatar, PersonName } from '../people'
import { cardOrigin, placeClear, toolbarBy } from '../place'
import { BLOCKED, type State, validBody } from '../state'
import { safe } from '../sync'
import { bodyParts, excerpt, reactionNames, resolvedLine } from '../thread'
import { relativeTime } from '../time'
import { touchActive } from '../touch'
import { type Cluster, type PagePoint, pinPoint } from '../track'
import { CloseButton } from './CloseButton'
import { fadeEnds, fadeTop } from './fade'
import { canFocus, inComment, useFocusKeeper } from './focus'
import { ENTER_KEY, KeyHint, sendKeys } from './Keys'
import { memo } from './memo'
import { useLeave } from './motion'
import { GuestName } from './NameField'
import type { AnchorCache } from './Pins'
import { revealPin } from './reveal'
import { SheetGrip } from './SheetGrip'
import { SignInError, SignInFoot } from './SignIn'
import { revealAboveSheet, revealPinAboveSheet, useSheetDrag, useSheetViewport } from './sheet'
import { Tip } from './Tooltip'

type Point = { x: number; y: number }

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
      <circle class="soft" cx="8" cy="8" r="6" />
      <path d="M5.4 8.2 7.2 10l3.5-3.8" />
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
  up: <path d="m4 9.75 4-4 4 4" />,
  down: <path d="m4 6.25 4 4 4-4" />,
  back: <path d="m9.75 4-4 4 4 4" />,
  send: <path d="M8 12.75V3.5M4 7.4l4-4 4 4" />,
  smile: (
    <>
      <path class="soft" d="M13.4 8.4A5.9 5.9 0 1 1 7.6 2.6" />
      <path d="M5.3 9.4c.5.95 1.35 1.5 2.4 1.5s1.9-.55 2.4-1.5M5.9 6.5v.3M9.5 6.5v.3" />
      <path d="M12.4 1.6v4.2M10.3 3.7h4.2" />
    </>
  ),
  pencil: (
    <>
      <path
        class="soft"
        d="M10.1 3.1a1.6 1.6 0 0 1 2.3 0l.5.5a1.6 1.6 0 0 1 0 2.3l-6.6 6.6-3.4.6.6-3.4 6.6-6.6Z"
      />
      <path d="m8.8 4.4 2.8 2.8" />
    </>
  ),
  trash: (
    <>
      <path class="soft" d="m3.9 4.6.6 7.6a1.5 1.5 0 0 0 1.5 1.4h4a1.5 1.5 0 0 0 1.5-1.4l.6-7.6" />
      <path d="M2.5 4.5h11M6 4.4v-.9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v.9" />
    </>
  ),
}

function widthBeside(card: HTMLElement): number {
  const list = (card.getRootNode() as ParentNode).querySelector?.('.list:not(.leaving)')
  if (!list || isSheet(innerWidth)) return innerWidth
  return Math.min(innerWidth, list.getBoundingClientRect().left)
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

function pinOf(state: State, clusters: Cluster[], own: Element | null): Point | null {
  const id = state.openThreadId.value
  const ids = id ? [id] : (state.openCluster.value ?? [])
  const cluster = clusters.find((c) => c.ids.some((other) => ids.includes(other)))
  if (cluster) return { x: cluster.x, y: cluster.y }
  const anchor =
    state.threads.value.find((t) => t.id === id)?.anchor ?? state.openDetail.value?.anchor
  if (!own || !anchor) return null
  const point = pinPoint(anchor, own)
  return point.visible ? point : null
}

function useResized(ref: { current: HTMLElement | null }, active: boolean) {
  const [, setSize] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || !active || typeof ResizeObserver !== 'function') return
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
  }, [active])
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
  const last = useRef<Point | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const openId = state.openThreadId.value
  const cluster = state.openCluster.value
  const own = useOwnElement(state, openId, structure, openId ? cache.element(openId) : null)
  const target = pinOf(state, clusters, own)
  if (target) last.current = target
  const view = openId ? `thread ${openId}` : `list ${cluster?.join(' ') ?? ''}`
  const sheet = isSheet(innerWidth)
  useResized(cardRef, !sheet)
  useSheetViewport(cardRef, sheet)
  const { stop, toggle, sizeFor } = useSheetDrag(cardRef, {
    active: sheet,
    start: 'half',
    onClose: state.close,
  })
  useLeave(cardRef, () => !state.openThreadId.value && !state.openCluster.value)

  useEffect(() => {
    const timer = setInterval(
      safe(() => setNow(Date.now())),
      TICK_MS,
    )
    return () => clearInterval(timer)
  }, [])

  const loaded = !!openId && state.openDetail.value?.id === openId
  useLayoutEffect(() => {
    const card = cardRef.current
    const scroller = card?.querySelector('.thread-scroll')
    if (!loaded || !card || !scroller) return
    sizeFor(card.offsetHeight + scroller.scrollHeight - scroller.clientHeight)
  }, [openId, loaded])

  const focusKey = state.cardFocus.value

  useLayoutEffect(() => {
    raiseHost()
    if (!sheet || !openId) return
    if (own) revealAboveSheet(own, cardRef.current)
    else if (target) revealPinAboveSheet(target.y, null, cardRef.current)
  }, [view])

  useLayoutEffect(() => {
    if (state.isPeeking()) return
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
    const pin = last.current ?? { x: innerWidth - 16, y: 16 }
    const placement = placeClear(
      pin,
      { width: card.offsetWidth, height: card.offsetHeight },
      { width: widthBeside(card), height: innerHeight },
      toolbarBy(card),
    )
    card.style.left = `${placement.x}px`
    card.style.top = `${placement.y}px`
    card.style.transformOrigin = cardOrigin(placement, pin)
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
      data-stop={stop}
      role="dialog"
      aria-label="Comment thread"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {sheet && <SheetGrip stop={stop} onToggle={toggle} />}
      {openId ? (
        <ThreadView
          key={openId}
          state={state}
          threadId={openId}
          now={now}
          focusCard={focusCard}
          cancelRef={cancelRef}
          onClose={state.close}
          sheet={sheet}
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

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <Tip label="Back" side="bottom">
      <button type="button" class="icon" aria-label="Back" onClick={onBack}>
        <Icon>{ICONS.back}</Icon>
      </button>
    </Tip>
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
        {onBack && <BackButton onBack={onBack} />}
        <span class="title">
          {`${summaries.length} ${summaries.length === 1 ? 'comment' : 'comments'}`}
        </span>
        <span class="head-actions">
          <CloseButton onClose={onClose} />
        </span>
      </div>
      <ul class="thread-list" ref={viewRef} data-tack-scroll onScroll={fadeTop}>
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
const POPS = '.menu-wrap, .comment-tools, .comment-menu, .picker'

function selectAll(field: HTMLInputElement | null) {
  if (!field) return
  field.focus({ preventScroll: true })
  field.select()
}

type Confirm = { kind: 'comment'; id: string } | { kind: 'thread' } | null

function useArrived(comments: Comment[] | undefined): Set<string> {
  const known = useRef<Set<string> | null>(null)
  const arrived = useRef(new Set<string>()).current
  if (comments) {
    for (const { id } of known.current ? comments : []) {
      if (!known.current?.has(id)) arrived.add(id)
    }
    known.current = new Set(comments.map(({ id }) => id))
  }
  return arrived
}

export const ThreadView = memo(function ThreadView({
  state,
  threadId,
  now,
  focusCard,
  cancelRef,
  sheet = false,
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
  sheet?: boolean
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
  const writable = state.canWrite.value
  const nameless = state.needsName.value
  const named = !nameless || validName(state.guestName.value)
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
  const [toolsFor, setToolsFor] = useState<string | null>(null)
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

  const atEnd = useAtEnd(scrollRef, !!detail)

  useLayoutEffect(() => {
    if (!detail) return
    const before = shown.current
    shown.current = ids
    const appended = !before || (lastId !== null && !before.includes(lastId))
    const scroller = scrollRef.current
    if (!appended || !scroller) return
    // A thread opens at the first comment, which is where people start reading.
    if (!before) return
    // A reply by someone else does not pull you away from what you are reading.
    if (!atEnd.current && !detail.comments.at(-1)?.mine) return
    scroller.scrollTop = scroller.scrollHeight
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
      } else if (toolsFor && ids.includes(toolsFor)) {
        setToolsFor(null)
        focusSoon((view) => inComment(view, toolsFor, '.comment-more'))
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

  // On a phone a tap anywhere else in the sheet puts away what is open.
  const popOpen = sheet && (menuOpen || !!toolsFor || !!pickerFor)
  useEffect(() => {
    const dialog = viewRef.current?.closest('[role="dialog"]')
    if (!popOpen || !dialog) return
    const onDown = safe((event: Event) => {
      if ((event.target as Element).closest(POPS)) return
      setMenuOpen(false)
      setToolsFor(null)
      setPickerFor(null)
    })
    dialog.addEventListener('pointerdown', onDown)
    return () => dialog.removeEventListener('pointerdown', onDown)
  }, [popOpen])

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
    void (resolved ? state.reopen() : state.resolve())
  }

  function send() {
    if (busy || !validBody(reply)) return
    const missing = nameless ? !named && '.name-field' : !me && '.google'
    if (missing) {
      viewRef.current?.querySelector<HTMLElement>(missing)?.focus({ preventScroll: true })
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
    if (!writable) return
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

  const arrived = useArrived(detail?.comments)

  return (
    <div class="thread-view" ref={viewRef}>
      <div class="card-head">
        {(onBack || state.openCluster.value) && (
          <BackButton onBack={onBack ?? (() => state.back())} />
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
          {writable && (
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
                  <button type="button" class="menu-item" onClick={() => state.markUnread()}>
                    Mark as unread
                  </button>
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
            arrived={arrived.has(comment.id)}
            now={now}
            busy={busy}
            editing={editing?.commentId === comment.id ? editing.text : null}
            confirming={confirm?.kind === 'comment' && confirm.id === comment.id}
            canDelete={owner || comment.mine}
            confirmText={onlyComment ? 'Delete this thread?' : 'Delete this comment?'}
            locked={confirm !== null}
            pickerOpen={pickerFor === comment.id}
            readOnly={!writable}
            compact={sheet}
            toolsOpen={toolsFor === comment.id}
            onToggleTools={() => {
              setPickerFor(null)
              setToolsFor(toolsFor === comment.id ? null : comment.id)
            }}
            onEdit={() => {
              setToolsFor(null)
              setConfirm(null)
              state.setEditing(threadId, { commentId: comment.id, text: comment.body })
            }}
            onEditText={(text) => state.setEditing(threadId, { commentId: comment.id, text })}
            onSave={async () => {
              if (!editing || !validBody(editing.text)) return
              if (mustSignIn(nameless ? FORGOTTEN : 'Sign in to save this edit.')) return
              const editButton = (view: HTMLElement) => toolButton(view, comment.id, 'Edit')
              focusSoon(editButton, true)
              if (!(await state.editComment(comment.id, editing.text))) dropFocus()
            }}
            onCancelEdit={() => {
              state.setEditing(threadId, null)
              focusSoon((view) => toolButton(view, comment.id, 'Edit'))
            }}
            onDelete={() => {
              setToolsFor(null)
              state.setEditing(threadId, null)
              setConfirm({ kind: 'comment', id: comment.id })
              focusSoon((view) => inComment(view, comment.id, '.confirm .text'))
            }}
            onCancelDelete={() => {
              setConfirm(null)
              focusSoon((view) => toolButton(view, comment.id, 'Delete'))
            }}
            onConfirmDelete={async () => {
              focusSoon(replyField, true)
              if (await state.deleteComment(comment.id)) setConfirm(null)
              else dropFocus()
            }}
            onTogglePicker={() => {
              setToolsFor(null)
              setPickerFor(pickerFor === comment.id ? null : comment.id)
            }}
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
        {nameless && (
          <div class="signin-foot">
            {prompt && (
              <p class="signin-why" role="status">
                {prompt}
              </p>
            )}
            <GuestName state={state} />
            <SignInError state={state} />
          </div>
        )}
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
          {(me || nameless) && (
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
        {!me && !nameless && <SignInFoot state={state} why={prompt} />}
        {error && error !== BLOCKED && (
          <p class="card-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  )
})

const FORGOTTEN = "This browser is no longer known as the writer, so this comment can't be edited."

function ConfirmRow({
  text,
  busy,
  onCancel,
  onConfirm,
}: {
  text: string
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
          Delete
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

/** Edit and Delete are behind the More button on a phone. */
function toolButton(view: HTMLElement, id: string, label: string): HTMLElement | null {
  return inComment(view, id, `[aria-label="${label}"]`) ?? inComment(view, id, '.comment-more')
}

const END_SLACK = 24

/** Follows the scrolling of a thread: whether it is at the end. */
function useAtEnd(ref: { current: HTMLElement | null }, loaded: boolean) {
  const atEnd = useRef(false)
  useLayoutEffect(() => {
    const scroller = ref.current
    if (!scroller || !loaded) return
    const look = safe(() => {
      fadeEnds(scroller)
      const { scrollTop, scrollHeight, clientHeight } = scroller
      atEnd.current = scrollTop > 0 && scrollHeight - clientHeight - scrollTop < END_SLACK
    })
    const resized = safe(() => {
      // The keyboard or a drag made it lower or taller: who was at the end stays there.
      if (atEnd.current) scroller.scrollTop = scroller.scrollHeight
      look()
    })
    scroller.addEventListener('scroll', look, { passive: true })
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resized) : null
    observer?.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', look)
      observer?.disconnect()
    }
  }, [loaded])
  // A new reply, an edit or an open menu changes how much is left below.
  useLayoutEffect(() => {
    if (ref.current && loaded) fadeEnds(ref.current)
  })
  return atEnd
}

type CommentRowProps = {
  comment: Comment
  arrived?: boolean
  now: number
  busy?: boolean
  editing?: string | null
  confirming?: boolean
  confirmText?: string
  locked?: boolean
  pickerOpen?: boolean
  readOnly?: boolean
  canDelete?: boolean
  /** Edit and Delete behind one button, for a phone. */
  compact?: boolean
  toolsOpen?: boolean
  onToggleTools?: () => void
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
  arrived = false,
  now,
  busy = false,
  editing = null,
  confirming = false,
  confirmText = 'Delete this comment?',
  locked = false,
  pickerOpen = false,
  readOnly = false,
  canDelete = comment.mine,
  compact = false,
  toolsOpen = false,
  onToggleTools = noop,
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
  const free = !isEditing && !confirming && !locked
  useLayoutEffect(() => {
    if (isEditing && canFocus(editRef.current)) editRef.current?.focus({ preventScroll: true })
  }, [isEditing])

  return (
    <article
      class={`comment${comment.mine ? ' own' : ''}${pickerOpen ? ' picking' : ''}${arrived ? ' arrived' : ''}`}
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
        <Reactions comment={comment} readOnly={readOnly} onReact={onReact} />
      </div>
      {!readOnly && !isEditing && !confirming && (
        <div class="comment-tools">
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
          {compact && free && (comment.mine || canDelete) && (
            <button
              type="button"
              class="tool-btn comment-more"
              aria-label="More for this comment"
              aria-expanded={toolsOpen}
              onClick={onToggleTools}
            >
              <Icon>{ICONS.more}</Icon>
            </button>
          )}
          {!compact && free && comment.mine && (
            <Tip label="Edit">
              <button type="button" class="tool-btn" aria-label="Edit" onClick={onEdit}>
                <Icon>{ICONS.pencil}</Icon>
              </button>
            </Tip>
          )}
          {!compact && free && canDelete && (
            <Tip label="Delete">
              <button type="button" class="tool-btn" aria-label="Delete" onClick={onDelete}>
                <Icon>{ICONS.trash}</Icon>
              </button>
            </Tip>
          )}
        </div>
      )}
      {compact && toolsOpen && !readOnly && free && (
        <div class="comment-menu" ref={showTools}>
          {comment.mine && (
            <button type="button" class="menu-item" aria-label="Edit" onClick={onEdit}>
              <Icon>{ICONS.pencil}</Icon>
              Edit
            </button>
          )}
          {canDelete && (
            <button type="button" class="menu-item danger" aria-label="Delete" onClick={onDelete}>
              <Icon>{ICONS.trash}</Icon>
              Delete
            </button>
          )}
        </div>
      )}
      {pickerOpen && <EmojiPicker focusFirst={pickedByKeyboard.current} onReact={onReact} />}
    </article>
  )
}

function showTools(menu: HTMLElement | null) {
  if (menu) revealPicker(menu)
}

function revealPicker(picker: HTMLElement) {
  const scroller = picker.closest('.thread-scroll')
  if (!scroller) return
  const area = scroller.getBoundingClientRect()
  const box = picker.getBoundingClientRect()
  if (box.bottom > area.bottom) scroller.scrollTop += box.bottom - area.bottom
}

function useBumps(reactions: ReactionSummary[]): Map<string, number> {
  const counts = useRef<Map<string, number> | null>(null)
  const bumps = useRef(new Map<string, number>()).current
  for (const { emoji, count } of counts.current ? reactions : []) {
    if (count > (counts.current?.get(emoji) ?? 0)) bumps.set(emoji, (bumps.get(emoji) ?? 0) + 1)
  }
  counts.current = new Map(reactions.map(({ emoji, count }) => [emoji, count]))
  return bumps
}

function Reactions({
  comment,
  readOnly,
  onReact,
}: {
  comment: Comment
  readOnly: boolean
  onReact: (emoji: ReactionEmoji) => void
}) {
  const bumps = useBumps(comment.reactions)
  if (comment.reactions.length === 0) return null
  return (
    <div class="reactions">
      {comment.reactions.map((reaction) => (
        <Chip
          key={reaction.emoji}
          id={`tip-${comment.id}-${REACTIONS.indexOf(reaction.emoji)}`}
          reaction={reaction}
          readOnly={readOnly}
          bump={bumps.get(reaction.emoji) ?? 0}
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
  readOnly,
  bump,
  onClick,
}: {
  id: string
  reaction: ReactionSummary
  readOnly: boolean
  bump: number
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
        aria-disabled={readOnly || undefined}
        onClick={readOnly ? undefined : onClick}
      >
        <span key={`glyph ${bump}`} class={bump ? 'glyph popped' : 'glyph'} aria-hidden="true">
          {reaction.emoji}
        </span>
        <span key={`count ${bump}`} class={bump ? 'rolled' : undefined} aria-hidden="true">
          {reaction.count}
        </span>
      </button>
    </Tip>
  )
}
