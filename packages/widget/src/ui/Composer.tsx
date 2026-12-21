import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { initials, personIndex } from '../people'
import { cardOrigin, placeCard } from '../place'
import { type Draft, type State, validBody, validName } from '../state'
import { touchActive } from '../touch'
import { pinPoint } from '../track'
import { CloseButton } from './CloseButton'
import { KeyHint, sendKeys } from './Keys'
import { LABEL_ROOM } from './metrics'
import { labelText, targetAt, useTapPicking } from './Picker'
import { pinTransform } from './Pins'
import { revealAboveSheet, useSheetViewport } from './sheet'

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
  const sheet = isSheet(innerWidth)
  const touch = touchActive.value
  const empty = body.trim() === '' && nameText.trim() === ''
  const layerRef = useRef<HTMLDivElement>(null)
  const [, setScrolled] = useState(0)

  const opened = useRef(false)

  useLayoutEffect(() => {
    raiseHost()
    const first = opened.current ? bodyRef.current : (nameRef.current ?? bodyRef.current)
    opened.current = true
    first?.focus({ preventScroll: true })
    if (sheet && revealAboveSheet(draft.el, cardRef.current)) setScrolled((n) => n + 1)
  }, [draft])

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    if (!sheet) {
      place(card, point)
      return
    }
    card.style.removeProperty('left')
    card.style.removeProperty('top')
  })

  useSheetViewport(cardRef, sheet)

  useTapPicking(
    layerRef,
    (x, y) => {
      const el = targetAt(x, y)
      if (el) state.pick(el, x, y)
    },
    touch && empty,
  )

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
  const label = touch && rect ? labelText(draft.el) : ''
  return (
    <>
      {touch && empty && <div class="layer" ref={layerRef} />}
      {rect && (
        <div
          class="target"
          style={{
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          }}
        >
          {touch && (
            <div class={rect.top < LABEL_ROOM ? 'label inside' : 'label'}>
              <span class="tag">{draft.el.localName}</span>
              {label && '  '}
              {label && <span class="text">{label}</span>}
            </div>
          )}
        </div>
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
        class={sheet ? 'card composer sheet' : 'card composer'}
        role="dialog"
        aria-label="New comment"
        onKeyDown={onKeyDown}
      >
        {sheet && (
          <div class="card-head">
            <span class="title">New comment</span>
            <span class="head-actions">
              <CloseButton disabled={saving} onClose={() => state.cancelDraft()} />
            </span>
          </div>
        )}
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
            {!touch && <KeyHint keys={sendKeys()} text="to post" />}
            {!sheet && (
              <button
                type="button"
                class="text"
                disabled={saving}
                onClick={() => state.cancelDraft()}
              >
                Cancel
              </button>
            )}
            <button type="submit" class="primary" disabled={!canPost} aria-busy={saving}>
              Post
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
