import type { Comment, ReactionEmoji, ReactionSummary } from '@stet/shared'
import { REACTIONS } from '@stet/shared/reaction-list'
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { resolveAnchor } from '../anchor/resolve'
import { draftFor } from '../drafts'
import { raiseHost } from '../host'
import { Avatar } from '../people'
import { cardOrigin, placeCard, type Rect } from '../place'
import { type State, validBody, validName } from '../state'
import { bodyParts, excerpt, historySentence, reactionNames } from '../thread'
import { relativeTime } from '../time'
import { type Cluster, pinPoint } from '../track'
import { memo } from './memo'
import type { AnchorCache } from './Pins'

type Target = { point: { x: number; y: number }; rect: Rect }

export const TICK_MS = 60_000
export const SHEET_BELOW = 640
const NO_IDS: string[] = []

export function composing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

const ICONS = {
  check: 'M4.5 10.5 8 14l7.5-8',
  reopen: 'M4 10a6 6 0 1 0 1.8-4.3M4 3.5v3h3',
  more: 'M5 10h.01M10 10h.01M15 10h.01',
  back: 'M12 4.5 6.5 10l5.5 5.5',
  send: 'M10 15.5v-11M5.5 9 10 4.5 14.5 9',
  smile:
    'M16.5 10a6.5 6.5 0 1 1-4-6M7.5 12a3.5 3.5 0 0 0 5 0M7.5 8h.01M12.5 8h.01M15.5 2.5v4M13.5 4.5h4',
}

function widthBeside(card: HTMLElement): number {
  const list = (card.getRootNode() as ParentNode).querySelector?.('.list')
  if (!list || innerWidth < SHEET_BELOW) return innerWidth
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

export function ThreadCard({
  state,
  clusters,
  cache,
  structure,
}: {
  state: State
  clusters: Cluster[]
  cache: AnchorCache
  structure: number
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

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  useLayoutEffect(() => {
    raiseHost()
    cardRef.current?.focus({ preventScroll: true })
  }, [view])

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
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
  })

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || composing(event)) return
    event.preventDefault()
    if (cancelRef.current?.()) return
    state.close()
  }

  const focusCard = useRef(() => cardRef.current?.focus({ preventScroll: true })).current

  return (
    <div
      ref={cardRef}
      class="card thread"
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
        />
      ) : (
        <ListView state={state} ids={cluster ?? NO_IDS} now={now} />
      )}
    </div>
  )
}

const ListView = memo(function ListView({
  state,
  ids,
  now,
}: {
  state: State
  ids: string[]
  now: number
}) {
  const details = state.listDetails.value
  const failed = state.listFailed.value
  const summaries = ids.flatMap((id) => {
    const found = state.threads.value.find((t) => t.id === id)
    return found ? [found] : []
  })
  return (
    <>
      <div class="card-head">
        <span class="title">
          {`${summaries.length} ${summaries.length === 1 ? 'comment' : 'comments'}`}
        </span>
      </div>
      <ul class="thread-list">
        {summaries.map((thread) => {
          const first = details[thread.id]?.comments[0]
          const broken = !first && failed.includes(thread.id)
          return (
            <li key={thread.id} class="thread-item">
              <button type="button" class="thread-row" onClick={() => state.open(thread.id)}>
                <Avatar person={thread.createdBy} />
                <span class="row-text">
                  <span class="row-line">
                    <span class="name">{thread.createdBy.name}</span>
                    <span class="meta">{relativeTime(thread.createdAt, now)}</span>
                  </span>
                  <span class={broken ? 'row-excerpt meta' : 'row-excerpt'}>
                    {first ? excerpt(first.body) : broken ? "Couldn't load" : '…'}
                  </span>
                </span>
              </button>
              {broken && (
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

type Confirm = { kind: 'comment'; id: string } | { kind: 'thread' } | null
type Pending =
  | { kind: 'reply' }
  | { kind: 'status' }
  | { kind: 'react'; commentId: string; emoji: ReactionEmoji }

export const ThreadView = memo(function ThreadView({
  state,
  threadId,
  now,
  focusCard,
  cancelRef,
  onBack,
  lead,
}: {
  state: State
  threadId: string
  now: number
  focusCard: () => void
  cancelRef: { current: (() => boolean) | null }
  onBack?: () => void
  lead?: ComponentChildren
}) {
  const detail = state.openDetail.value?.id === threadId ? state.openDetail.value : null
  const summary = state.threads.value.find((t) => t.id === threadId)
  const head = detail ?? summary
  const busy = state.threadBusy.value
  const error = state.threadError.value
  const known = state.name.value ?? state.me.value?.name ?? null
  const askName = known === null
  const draft = draftFor(state.drafts.value, threadId)
  const reply = draft.reply
  const ids = detail?.comments.map((c) => c.id) ?? []
  const editing = draft.editing && ids.includes(draft.editing.commentId) ? draft.editing : null
  const [nameText, setNameText] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [rawConfirm, setConfirm] = useState<Confirm>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [rawPicker, setPickerFor] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const replyRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const shown = useRef<string[] | null>(null)
  const confirm = rawConfirm?.kind === 'comment' && !ids.includes(rawConfirm.id) ? null : rawConfirm
  const pickerFor = rawPicker && ids.includes(rawPicker) ? rawPicker : null
  const creator = !!head && head.createdBy.id === state.me.value?.id
  const resolved = head?.status === 'resolved'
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
      } else if (menuOpen) setMenuOpen(false)
      else return false
      focusCard()
      return true
    }
    cancelRef.current = cancel
    return () => {
      if (cancelRef.current === cancel) cancelRef.current = null
    }
  })

  function run(action: Pending, name: string) {
    if (action.kind === 'reply') {
      const text = draftFor(state.drafts.value, threadId).reply
      if (validBody(text)) void state.reply(text, name)
    } else if (action.kind === 'status') {
      void (resolved ? state.reopen(name) : state.resolve(name))
    } else {
      void state.react(action.commentId, action.emoji, name)
    }
  }

  function withName(action: Pending) {
    const name = askName ? nameText.trim() : known
    if (name && validName(name)) {
      setPending(null)
      run(action, name)
      return
    }
    setPending(action)
    nameRef.current?.focus({ preventScroll: true })
  }

  function continueWithName() {
    if (!pending || !validName(nameText)) return
    setPending(null)
    run(pending, nameText.trim())
  }

  function send() {
    if (busy || !validBody(reply)) return
    withName({ kind: 'reply' })
  }

  function react(comment: Comment, emoji: ReactionEmoji) {
    setPickerFor(null)
    const on = !comment.reactions.find((r) => r.emoji === emoji)?.mine
    if (!on) {
      void state.react(comment.id, emoji, null)
      return
    }
    withName({ kind: 'react', commentId: comment.id, emoji })
  }

  const menuId = `more-${threadId}`

  return (
    <div class="thread-view">
      <div class="card-head">
        {(onBack || state.openCluster.value) && (
          <button
            type="button"
            class="icon"
            aria-label="Back"
            onClick={() => (onBack ? onBack() : state.back())}
          >
            <Icon d={ICONS.back} />
          </button>
        )}
        {head && (
          <span class="head-text">
            <span class="name">{head.createdBy.name}</span>
            <span class="meta">{relativeTime(head.createdAt, now)}</span>
          </span>
        )}
        <span class="head-actions">
          <button
            type="button"
            class="icon"
            aria-label={resolved ? 'Reopen' : 'Resolve'}
            title={resolved ? 'Reopen' : 'Resolve'}
            disabled={busy || !head}
            onClick={() => withName({ kind: 'status' })}
          >
            <Icon d={resolved ? ICONS.reopen : ICONS.check} />
          </button>
          {creator && (
            <span class="menu-wrap">
              <button
                type="button"
                class="icon"
                aria-label="More"
                aria-expanded={menuOpen}
                aria-controls={menuId}
                onClick={() => setMenuOpen(!menuOpen)}
              >
                <Icon d={ICONS.more} />
              </button>
              {menuOpen && (
                <div class="menu" id={menuId}>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      setConfirm({ kind: 'thread' })
                    }}
                  >
                    Delete thread
                  </button>
                </div>
              )}
            </span>
          )}
        </span>
      </div>
      {confirm?.kind === 'thread' && (
        <ConfirmRow
          text="Delete this thread?"
          busy={busy}
          onCancel={() => {
            setConfirm(null)
            focusCard()
          }}
          onConfirm={() => void state.deleteThread()}
        />
      )}
      {lead}
      <div class="thread-scroll" ref={scrollRef} aria-busy={!detail}>
        {detail?.comments.map((comment) => (
          <CommentRow
            key={comment.id}
            comment={comment}
            now={now}
            busy={busy}
            editing={editing?.commentId === comment.id ? editing.text : null}
            confirming={confirm?.kind === 'comment' && confirm.id === comment.id}
            confirmText={onlyComment ? 'Delete this thread?' : 'Delete this comment?'}
            locked={confirm !== null}
            pickerOpen={pickerFor === comment.id}
            onEdit={() => {
              setConfirm(null)
              state.setEditing(threadId, { commentId: comment.id, text: comment.body })
            }}
            onEditText={(text) => state.setEditing(threadId, { commentId: comment.id, text })}
            onSave={async () => {
              if (!editing || !validBody(editing.text)) return
              if (await state.editComment(comment.id, editing.text)) focusCard()
            }}
            onCancelEdit={() => {
              state.setEditing(threadId, null)
              focusCard()
            }}
            onDelete={() => {
              state.setEditing(threadId, null)
              setConfirm({ kind: 'comment', id: comment.id })
            }}
            onCancelDelete={() => {
              setConfirm(null)
              focusCard()
            }}
            onConfirmDelete={async () => {
              if (await state.deleteComment(comment.id)) {
                setConfirm(null)
                focusCard()
              }
            }}
            onTogglePicker={() => setPickerFor(pickerFor === comment.id ? null : comment.id)}
            onReact={(emoji) => react(comment, emoji)}
          />
        ))}
        {detail && detail.events.length > 0 && (
          <div class="history">
            <button
              type="button"
              class="history-toggle"
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen(!historyOpen)}
            >
              History
            </button>
            {historyOpen && (
              <ol class="history-list">
                {detail.events.map((event) => (
                  <li key={event.id}>
                    <span>{historySentence(event)}</span>
                    <span class="meta">{relativeTime(event.createdAt, now)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
      <form
        class="reply"
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        {askName && (
          <input
            ref={nameRef}
            class="field"
            type="text"
            aria-label="Your name"
            placeholder="Your name"
            autocomplete="name"
            value={nameText}
            onInput={(event) => setNameText(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || composing(event)) return
              event.preventDefault()
              if (pending) continueWithName()
              else replyRef.current?.focus({ preventScroll: true })
            }}
          />
        )}
        {askName && pending && (
          <p class="hint">
            <span>Add your name to continue.</span>
            <button
              type="button"
              class="text"
              disabled={!validName(nameText) || busy}
              onClick={continueWithName}
            >
              Continue
            </button>
          </p>
        )}
        <div class="reply-row">
          <textarea
            ref={replyRef}
            class="field reply-field"
            aria-label="Reply"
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
          {reply.trim() !== '' && (
            <button
              type="submit"
              class="send"
              aria-label="Send"
              disabled={busy || !validBody(reply)}
              aria-busy={busy}
            >
              <Icon d={ICONS.send} />
            </button>
          )}
        </div>
        {error && (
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
    <p class="comment-body">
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

export type CommentRowProps = {
  comment: Comment
  now: number
  busy?: boolean
  editing?: string | null
  confirming?: boolean
  confirmText?: string
  locked?: boolean
  pickerOpen?: boolean
  onEdit?: () => void
  onEditText?: (text: string) => void
  onSave?: () => void
  onCancelEdit?: () => void
  onDelete?: () => void
  onCancelDelete?: () => void
  onConfirmDelete?: () => void
  onTogglePicker?: () => void
  onReact?: (emoji: ReactionEmoji) => void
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
  const isEditing = editing !== null
  useLayoutEffect(() => {
    if (isEditing) editRef.current?.focus({ preventScroll: true })
  }, [isEditing])

  return (
    <article class="comment" data-comment={comment.id}>
      <div class="comment-head">
        <Avatar person={comment.author} />
        <span class="name">{comment.author.name}</span>
        <span class="meta">{relativeTime(comment.createdAt, now)}</span>
        {comment.editedAt !== null && <span class="meta">edited</span>}
        {comment.mine && !isEditing && !confirming && !locked && (
          <span class="comment-actions">
            <button type="button" class="text small" onClick={onEdit}>
              Edit
            </button>
            <button type="button" class="text small" onClick={onDelete}>
              Delete
            </button>
          </span>
        )}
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
            aria-label="Edit comment"
            rows={2}
            value={editing}
            onInput={(event) => onEditText(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !composing(event)) {
                event.preventDefault()
                onSave()
              }
            }}
          />
          <div class="actions">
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
      <Reactions
        comment={comment}
        pickerOpen={pickerOpen}
        onTogglePicker={onTogglePicker}
        onReact={onReact}
      />
    </article>
  )
}

function placePicker(picker: HTMLElement) {
  const scroller = picker.closest('.thread-scroll')
  const row = picker.closest('.reactions')
  if (!scroller || !row) return
  picker.classList.remove('up')
  const area = scroller.getBoundingClientRect()
  const history = scroller.querySelector('.history')?.getBoundingClientRect()
  const limit = history ? Math.min(area.bottom, history.top) : area.bottom
  const below = picker.getBoundingClientRect()
  if (below.bottom <= limit) return
  const above = row.getBoundingClientRect().top - 4 - below.height
  if (above >= area.top) {
    picker.classList.add('up')
    return
  }
  scroller.scrollTop += below.bottom - limit
}

function Reactions({
  comment,
  pickerOpen,
  onTogglePicker,
  onReact,
}: {
  comment: Comment
  pickerOpen: boolean
  onTogglePicker: () => void
  onReact: (emoji: ReactionEmoji) => void
}) {
  const empty = comment.reactions.length === 0
  const pickerRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (pickerOpen && pickerRef.current) placePicker(pickerRef.current)
  }, [pickerOpen])
  return (
    <div class={empty ? 'reactions empty' : 'reactions'}>
      {comment.reactions.map((reaction) => (
        <Chip
          key={reaction.emoji}
          id={`tip-${comment.id}-${REACTIONS.indexOf(reaction.emoji)}`}
          reaction={reaction}
          onClick={() => onReact(reaction.emoji)}
        />
      ))}
      <span class="picker-wrap">
        <button
          type="button"
          class="add-reaction"
          aria-label="Add reaction"
          aria-expanded={pickerOpen}
          onClick={onTogglePicker}
        >
          <Icon d={ICONS.smile} />
        </button>
        {pickerOpen && (
          <span class="picker" role="toolbar" aria-label="Reactions" ref={pickerRef}>
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                class="emoji"
                aria-label={emoji}
                onClick={() => onReact(emoji)}
              >
                {emoji}
              </button>
            ))}
          </span>
        )}
      </span>
    </div>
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
  const [shown, setShown] = useState(false)
  const label = `${reaction.emoji} ${reaction.count}${reaction.mine ? ', you reacted' : ''}`
  return (
    <span class="chip-wrap">
      <button
        type="button"
        class={reaction.mine ? 'chip mine' : 'chip'}
        aria-label={label}
        aria-describedby={id}
        onClick={onClick}
        onMouseEnter={() => setShown(true)}
        onMouseLeave={() => setShown(false)}
        onFocus={() => setShown(true)}
        onBlur={() => setShown(false)}
      >
        <span aria-hidden="true">{reaction.emoji}</span>
        <span aria-hidden="true">{reaction.count}</span>
      </button>
      <Tooltip id={id} shown={shown}>
        {reactionNames(reaction)}
      </Tooltip>
    </span>
  )
}

function Tooltip({
  id,
  shown,
  children,
}: {
  id: string
  shown: boolean
  children: ComponentChildren
}) {
  return (
    <span id={id} class="tooltip" role="tooltip" hidden={!shown}>
      {children}
    </span>
  )
}
