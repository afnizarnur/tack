import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { validName } from '../name'
import { Avatar, personIndex } from '../people'
import { cardOrigin, placeCard } from '../place'
import { BLOCKED, type Draft, type State, validBody } from '../state'
import { touchActive } from '../touch'
import { pinPoint } from '../track'
import { canFocus } from './focus'
import { KeyHint, sendKeys } from './Keys'
import { LABEL_ROOM } from './metrics'
import { useLeave } from './motion'
import { GuestName } from './NameField'
import { labelText, targetAt, useTapPicking } from './Picker'
import { PinShape } from './PinShape'
import { pinTransform } from './Pins'
import { SignInButton, SignInError } from './SignIn'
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

function place(card: HTMLElement, point: { x: number; y: number }) {
  const placement = placeCard(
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
  const { body } = state.composerText.value
  const cardRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const writable = state.canWrite.value
  const saving = state.saving.value
  const nameless = state.needsName.value
  const named = nameless ? validName(state.guestName.value) : writable
  const canPost = named && !saving && validBody(body)
  const point = livePoint(draft)
  const me = state.me.value
  const sheet = isSheet(innerWidth)
  const touch = touchActive.value
  const empty = body.trim() === ''
  const layerRef = useRef<HTMLDivElement>(null)
  useLeave(cardRef, () => !state.draft.value)
  const [, setScrolled] = useState(0)

  useLayoutEffect(() => {
    raiseHost()
    bodyRef.current?.focus({ preventScroll: true })
    if (sheet && revealAboveSheet(draft.el, cardRef.current)) setScrolled((n) => n + 1)
  }, [draft])

  const wasWritable = useRef(writable)
  useLayoutEffect(() => {
    if (writable && !wasWritable.current && canFocus(bodyRef.current)) {
      bodyRef.current?.focus({ preventScroll: true })
    }
    wasWritable.current = writable
  }, [writable])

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
    const missing = nameless ? !named && '.name-field' : !me && '.google'
    if (missing)
      cardRef.current?.querySelector<HTMLElement>(missing)?.focus({ preventScroll: true })
    if (!canPost) return
    const ok = await state.submitDraft(body)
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
        data-color={me ? personIndex(me.id) : undefined}
        style={{ transform: pinTransform(point.x, point.y) }}
        aria-hidden="true"
      >
        <span class="bubble">
          <PinShape pin={state.theme.pin} />
          {me ? (
            <Avatar person={me} size={28} />
          ) : (
            <span class="avatar" data-size="28">
              <svg class="plus" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 3.75v8.5M3.75 8h8.5" />
              </svg>
            </span>
          )}
        </span>
      </span>
      <div
        ref={cardRef}
        class={sheet ? 'card composer sheet' : 'card composer'}
        role="dialog"
        aria-label="New comment"
        onKeyDown={onKeyDown}
      >
        <form
          data-tack-scroll={sheet ? '' : undefined}
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <textarea
            ref={bodyRef}
            class="field body"
            dir="auto"
            aria-label="Comment"
            aria-keyshortcuts="Meta+Enter Control+Enter"
            placeholder="Add a comment"
            rows={3}
            value={body}
            onInput={(event) => state.setComposerText({ body: event.currentTarget.value })}
          />
          {nameless && <GuestName state={state} />}
          {state.saveError.value && (
            <p class="composer-error" role="alert">
              {state.saveError.value}
            </p>
          )}
          {me?.isBlocked && !state.saveError.value && <p class="composer-error">{BLOCKED}</p>}
          {!me && <SignInError state={state} />}
          <div class="actions">
            {!touch && (writable || nameless) && <KeyHint keys={sendKeys()} text="to post" />}
            <button
              type="button"
              class="text"
              disabled={saving}
              onClick={() => state.cancelDraft()}
            >
              Cancel
            </button>
            {!me && !nameless && <SignInButton state={state} />}
            {(writable || nameless) && (
              <button type="submit" class="primary" disabled={!canPost} aria-busy={saving}>
                Post
              </button>
            )}
          </div>
        </form>
      </div>
    </>
  )
}
