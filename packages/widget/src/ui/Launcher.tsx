import type { State } from '../state'

function CommentIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4.5 14.5 3 17V5.5A2.5 2.5 0 0 1 5.5 3h9A2.5 2.5 0 0 1 17 5.5v6.5a2.5 2.5 0 0 1-2.5 2.5h-10Z" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M7.5 5.5h9M7.5 10h9M7.5 14.5h9M3.5 5.5h.01M3.5 10h.01M3.5 14.5h.01" />
    </svg>
  )
}

export function Launcher({ state, shortcut }: { state: State; shortcut: boolean }) {
  const commenting = state.mode.value === 'comment'
  const open = state.threads.value.filter((t) => t.status === 'open').length
  return (
    <div class="bar" role="toolbar" aria-label="Stet">
      <button
        type="button"
        aria-label="Comment"
        data-launcher="comment"
        aria-pressed={commenting}
        title={shortcut ? 'Comment (C)' : 'Comment'}
        onClick={() => state.toggleMode()}
      >
        <CommentIcon />
      </button>
      <button
        type="button"
        class={open > 0 ? 'with-count' : undefined}
        aria-label={open > 0 ? `Comments, ${open} open` : 'Comments'}
        aria-expanded={state.listOpen.value}
        data-launcher="comments"
        title="Comments"
        onClick={() => state.toggleList()}
      >
        <ListIcon />
        {open > 0 && (
          <span class="count" aria-hidden="true">
            {open}
          </span>
        )}
      </button>
    </div>
  )
}
