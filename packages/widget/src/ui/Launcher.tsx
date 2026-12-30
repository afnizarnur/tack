import type { State } from '../state'
import { touchActive } from '../touch'
import { isUnread } from '../unread'
import { COMMENT_KEY, ESCAPE_KEY, Keys, SHIFT_KEY } from './Keys'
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

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8Z" />
      <circle cx="8" cy="8" r="1.75" />
      {off && <path d="m3 13 10-10" />}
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
  const hidden = state.pinsHidden.value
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
          <span class="word" aria-hidden="true">
            Comment
          </span>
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
      {!commenting && (
        <Tip
          label={hidden ? 'Show pins' : 'Hide pins'}
          keys={shortcut ? [SHIFT_KEY, COMMENT_KEY] : undefined}
        >
          <button
            type="button"
            aria-label={hidden ? 'Show pins' : 'Hide pins'}
            aria-keyshortcuts={shortcut ? 'Shift+C' : undefined}
            data-launcher="pins"
            onClick={() => state.togglePins()}
          >
            <EyeIcon off={hidden} />
          </button>
        </Tip>
      )}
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
