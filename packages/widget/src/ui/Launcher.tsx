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
      <path class="soft" d="M8 2a6 6 0 1 1 0 12H3.4A1.4 1.4 0 0 1 2 12.6V8a6 6 0 0 1 6-6Z" />
      <path class="plus" d="M8 5.5v5M5.5 8h5" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 4h7.5M6 8h7.5M6 12h4.5" />
      <path d="M2.75 4v.01M2.75 8v.01M2.75 12v.01" stroke-width="2.2" />
    </svg>
  )
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        class="soft"
        d="M1.9 8.7a1.4 1.4 0 0 1 0-1.4C3.2 5.1 5.5 3.7 8 3.7s4.8 1.4 6.1 3.6a1.4 1.4 0 0 1 0 1.4c-1.3 2.2-3.6 3.6-6.1 3.6S3.2 10.9 1.9 8.7Z"
      />
      <circle class="pupil" cx="8" cy="8" r="1.9" />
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
