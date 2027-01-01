import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { raiseHost } from '../host'
import { isSheet } from '../layout'
import { validName } from '../name'
import { cardOrigin, placeClear, toolbarBy } from '../place'
import { spotPoint } from '../spot'
import { BLOCKED, type Draft, type State, validBody } from '../state'
import { touchActive } from '../touch'
import { pinPoint } from '../track'
import { canFocus } from './focus'
import { KeyHint, sendKeys } from './Keys'
import { LooseBubble, pinColor } from './LoosePin'
import { useLeave } from './motion'
import { GuestName } from './NameField'
import { targetAt, useTapPicking } from './Picker'
import { pinTransform } from './Pins'
import { SheetGrip } from './SheetGrip'
import { SignInButton, SignInError } from './SignIn'
import { revealAboveSheet, revealPinAboveSheet, useSheetDrag, useSheetViewport } from './sheet'

function livePoint({ el, anchor, x, y }: Draft): { x: number; y: number } {
  if (!el) return anchor.spot ? spotPoint(anchor.spot) : { x, y }
  try {
    if (el.isConnected) {
      const point = pinPoint(anchor, el)
      if (point.visible) return { x: point.x, y: point.y }
    }
  } catch {}
  return { x, y }
}

function place(card: HTMLElement, point: { x: number; y: number }) {
  const placement = placeClear(
    point,
    { width: card.offsetWidth, height: card.offsetHeight },
    { width: innerWidth, height: innerHeight },
    toolbarBy(card),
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

export function Composer({
  state,
  draft,
}: {
  state: State
  draft: Draft
  /** Changes when the page moved. Without it nothing here is new, and the pin would stay behind. */
  tick?: number
}) {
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
    if (!sheet) return
    const shown = revealAboveSheet(draft.el, cardRef.current)
    const pinned = revealPinAboveSheet(livePoint(draft).y, draft.el, cardRef.current)
    if (shown || pinned) setScrolled((n) => n + 1)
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
  useSheetDrag(cardRef, {
    active: sheet,
    start: null,
    mayClose: () => empty && !saving,
    onClose: () => state.cancelDraft(),
  })

  useTapPicking(layerRef, (x, y) => state.pick(targetAt(x, y), x, y), touch && empty)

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

  return (
    <>
      {touch && empty && <div class="layer" ref={layerRef} />}
      <span
        class="pin draft"
        data-color={pinColor(me)}
        style={{ transform: pinTransform(point.x, point.y) }}
        aria-hidden="true"
      >
        <LooseBubble person={me} pin={state.theme.pin} />
      </span>
      <div
        ref={cardRef}
        class={sheet ? 'card composer sheet' : 'card composer'}
        role="dialog"
        aria-label="New comment"
        onKeyDown={onKeyDown}
      >
        {sheet && <SheetGrip />}
        <form
          data-tack-scroll={sheet ? '' : undefined}
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {nameless && <GuestName state={state} />}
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
