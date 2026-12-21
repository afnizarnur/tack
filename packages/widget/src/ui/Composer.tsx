import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { initials, personIndex } from '../people'
import { cardOrigin, placeCard } from '../place'
import { type Draft, type State, validBody, validName } from '../state'
import { pinPoint } from '../track'
import { KeyHint, sendKeys } from './Keys'
import { pinTransform } from './Pins'

function livePoint(draft: Draft): { x: number; y: number; rect: DOMRect | null } {
  try {
    if (draft.el.isConnected) {
      const point = pinPoint(draft.anchor, draft.el)
      if (point.visible) return { x: point.x, y: point.y, rect: draft.el.getBoundingClientRect() }
    }
  } catch {}
  return { x: draft.x, y: draft.y, rect: null }
}

function place(card: HTMLElement, point: { x: number; y: number; rect: DOMRect | null }) {
  const element = point.rect ?? { left: point.x, top: point.y, width: 0, height: 0 }
  const placement = placeCard(
    element,
    point,
    { width: card.offsetWidth, height: card.offsetHeight },
    { width: innerWidth, height: innerHeight },
  )
  card.style.left = `${placement.x}px`
  card.style.top = `${placement.y}px`
  card.style.transformOrigin = cardOrigin(placement, point)
  card.dataset.side = placement.side
  card.dataset.enter ??= placement.side
}

function composing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229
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

  const opened = useRef(false)

  useLayoutEffect(() => {
    raiseHost()
    const first = opened.current ? bodyRef.current : (nameRef.current ?? bodyRef.current)
    opened.current = true
    first?.focus({ preventScroll: true })
  }, [draft])

  useLayoutEffect(() => {
    if (cardRef.current) place(cardRef.current, point)
  })

  async function submit() {
    if (!canPost) return
    const ok = await state.submitDraft(body, authorName)
    if (!ok && state.draft.value === draft) bodyRef.current?.focus({ preventScroll: true })
  }

  function onKeyDown(event: KeyboardEvent) {
    if (composing(event)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      state.cancelDraft()
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      submit()
    } else if (event.key === 'Enter' && event.target === nameRef.current) {
      event.preventDefault()
      bodyRef.current?.focus({ preventScroll: true })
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
        <span class="avatar" data-size="28" data-color={me ? personIndex(me.id) : undefined}>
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
            <div class="composer-name">
              <label class="field-label" for="stet-composer-name">
                Your name
              </label>
              <input
                ref={nameRef}
                id="stet-composer-name"
                class="field"
                type="text"
                aria-label="Your name"
                aria-describedby="stet-composer-name-help"
                placeholder="Your name"
                autocomplete="name"
                value={nameText}
                onInput={(event) => setNameText(event.currentTarget.value)}
              />
              <p class="help" id="stet-composer-name-help">
                Shown with your comments. We only ask once.
              </p>
            </div>
          )}
          <textarea
            ref={bodyRef}
            class="field body"
            aria-label="Comment"
            aria-keyshortcuts="Meta+Enter Control+Enter"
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
            <KeyHint keys={sendKeys()} text="to post" />
            <button
              type="button"
              class="text"
              disabled={saving}
              onClick={() => state.cancelDraft()}
            >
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
