import type { State } from '../state'
import { touchActive } from '../touch'
import { isUnread } from '../unread'
import { COMMENT_KEY, ESCAPE_KEY, Keys } from './Keys'
import { Tip } from './Tooltip'

function BrandMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2.5a5.5 5.5 0 1 1 0 11H3.5a1 1 0 0 1-1-1V8A5.5 5.5 0 0 1 8 2.5Z" />
    </svg>
  )
}

function CommentIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 2.75h9a1.25 1.25 0 0 1 1.25 1.25v6a1.25 1.25 0 0 1-1.25 1.25H8.25L5 13.25v-2H3.5A1.25 1.25 0 0 1 2.25 10V4A1.25 1.25 0 0 1 3.5 2.75Z" />
      <path d="M8 5.25v3.5M6.25 7h3.5" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.75 4.25h10.5M2.75 8h10.5M2.75 11.75h6.5" />
    </svg>
  )
}

function commentsLabel(open: number, unread: number): string {
  const parts = ['Comments']
  if (open > 0) parts.push(`${open} open`)
  if (unread > 0) parts.push(`${unread} unread`)
  return parts.join(', ')
}

export function Launcher({ state, shortcut }: { state: State; shortcut: boolean }) {
  const placing = state.placing.value !== null
  const commenting = state.mode.value === 'comment'
  const openThreads = state.threads.value.filter((t) => t.status === 'open')
  const open = openThreads.length
  const seen = state.seenMap.value
  const myId = state.me.value?.id ?? null
  const unread = openThreads.filter((t) => isUnread(t, seen, myId, state.openThreadId.value)).length
  return (
    <div class="bar" role="toolbar" aria-label="Tack">
      <span class="brand" aria-hidden="true">
        <BrandMark />
      </span>
      <Tip label="Comment" keys={shortcut ? [COMMENT_KEY] : undefined}>
        <button
          type="button"
          aria-label="Comment"
          aria-keyshortcuts={shortcut ? COMMENT_KEY : undefined}
          data-launcher="comment"
          aria-pressed={commenting}
          onClick={() => state.toggleMode()}
        >
          <CommentIcon />
        </button>
      </Tip>
      <Tip label="Comments">
        <button
          type="button"
          class={open > 0 ? 'with-count' : undefined}
          aria-label={commentsLabel(open, unread)}
          aria-expanded={state.listOpen.value}
          data-launcher="comments"
          onClick={() => state.toggleList()}
        >
          <ListIcon />
          {open > 0 && (
            <span class="count" aria-hidden="true">
              {open}
            </span>
          )}
          {unread > 0 && <span class="dot" aria-hidden="true" />}
        </button>
      </Tip>
      {commenting &&
        (touchActive.value ? (
          <span class="bar-hint">
            {placing ? 'Tap where this comment belongs' : 'Tap anything to comment'}
          </span>
        ) : (
          <span class="bar-hint">
            {placing ? 'Click where this comment belongs' : 'Click anything to comment'}
            <Keys keys={[ESCAPE_KEY]} />
          </span>
        ))}
    </div>
  )
}
