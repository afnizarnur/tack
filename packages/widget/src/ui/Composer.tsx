import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { initials, personColor } from '../people'
import { type Draft, type State, validBody, validName } from '../state'
import { pinPoint } from '../track'
import { PIN_SIZE, pinTransform } from './Pins'

const CARD_WIDTH = 300
const GAP = 8
const MARGIN = 8

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)))
}

function livePoint(draft: Draft): { x: number; y: number; rect: DOMRect | null } {
  try {
    if (draft.el.isConnected) {
      const point = pinPoint(draft.anchor, draft.el)
      if (point.visible) return { x: point.x, y: point.y, rect: draft.el.getBoundingClientRect() }
    }
  } catch {}
  return { x: draft.x, y: draft.y, rect: null }
}

function place(card: HTMLElement, x: number, y: number) {
  const height = card.offsetHeight
  let left = x + PIN_SIZE + GAP
  if (left + CARD_WIDTH > innerWidth - MARGIN) left = x - GAP - CARD_WIDTH
  let top = y - PIN_SIZE
  if (top + height > innerHeight - MARGIN) top = y - height
  card.style.left = `${clamp(left, MARGIN, innerWidth - CARD_WIDTH - MARGIN)}px`
  card.style.top = `${clamp(top, MARGIN, innerHeight - height - MARGIN)}px`
}

export function Composer({ state, draft }: { state: State; draft: Draft }) {
  const [body, setBody] = useState('')
  const [nameText, setNameText] = useState('')
  const cardRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const askName = state.name.value === null
  const saving = state.saving.value
  const authorName = askName ? nameText : (state.name.value ?? '')
  const canPost = !saving && validBody(body) && validName(authorName)
  const point = livePoint(draft)
  const me = state.me.value

  useLayoutEffect(() => {
    raiseHost()
    ;(nameRef.current ?? bodyRef.current)?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (cardRef.current) place(cardRef.current, point.x, point.y)
  })

  function submit() {
    if (canPost) state.submitDraft(body, authorName)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      state.cancelDraft()
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      submit()
    }
  }

  const rect = point.rect
  return (
    <>
      {rect && (
        <div
          class="target"
          style={{
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          }}
        />
      )}
      <span
        class="pin draft"
        style={{ transform: pinTransform(point.x, point.y) }}
        aria-hidden="true"
      >
        <span
          class="avatar"
          data-size="28"
          style={me ? { background: personColor(me.id) } : undefined}
        >
          {initials(authorName)}
        </span>
      </span>
      <div
        ref={cardRef}
        class="card composer"
        role="dialog"
        aria-label="New comment"
        onKeyDown={onKeyDown}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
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
            />
          )}
          <textarea
            ref={bodyRef}
            class="field body"
            aria-label="Comment"
            placeholder="Add a comment"
            rows={3}
            value={body}
            onInput={(event) => setBody(event.currentTarget.value)}
          />
          {state.saveError.value && (
            <p class="composer-error" role="alert">
              {state.saveError.value}
            </p>
          )}
          <div class="actions">
            <button type="button" class="text" onClick={() => state.cancelDraft()}>
              Cancel
            </button>
            <button type="submit" class="primary" disabled={!canPost} aria-busy={saving}>
              Post
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
