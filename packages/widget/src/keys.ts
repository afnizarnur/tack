import { fromHost, relay } from './host'
import type { Mode, State } from './state'
import { safe } from './sync'

const TEXT_TAGS = new Set(['input', 'textarea', 'select'])

function isTextTarget(target: EventTarget | undefined): boolean {
  if (!(target instanceof Element)) return false
  if (TEXT_TAGS.has(target.localName)) return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  const editable = target.closest('[contenteditable]')
  return !!editable && editable.getAttribute('contenteditable') !== 'false'
}

export function shortcutAction(
  event: KeyboardEvent,
  mode: Mode,
  enabled: boolean,
): 'toggle' | 'leave' | 'pins' | null {
  if (event.repeat || event.isComposing) return null
  if (event.metaKey || event.ctrlKey || event.altKey) return null
  if (isTextTarget(event.composedPath()[0])) return null
  if (event.shiftKey) return enabled && event.key.toLowerCase() === 'c' ? 'pins' : null
  if (event.key === 'Escape') return mode === 'comment' ? 'leave' : null
  if (enabled && (event.key === 'c' || event.key === 'C')) return 'toggle'
  return null
}

export function pageEscape(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.repeat || event.isComposing) return false
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false
  const path = event.composedPath()
  if (path.some((node) => node instanceof Element && node.localName === 'tack-root')) return false
  return !isTextTarget(path[0])
}

const KEY_FIELDS = [
  'key',
  'code',
  'location',
  'repeat',
  'isComposing',
  'keyCode',
  'charCode',
  'which',
  'altKey',
  'ctrlKey',
  'metaKey',
  'shiftKey',
] as const

// Firefox makes every KeyboardEvent composed, so a copy of that type would leave the shadow root
// and be relayed again without end. A plain Event stays inside.
export function cloneKey(event: KeyboardEvent): Event {
  const copy = new Event(event.type, {
    bubbles: event.bubbles,
    cancelable: event.cancelable,
    composed: false,
  })
  for (const field of KEY_FIELDS) Object.defineProperty(copy, field, { value: event[field] })
  return copy
}

function pageEscapeHandled(state: State): boolean {
  if (state.escape()) return true
  if (!state.draft.value || state.saving.value) return false
  const { body, name } = state.composerText.value
  if (body.trim() !== '' || name.trim() !== '') return false
  state.cancelDraft()
  return true
}

export function installShortcut(state: State, enabled: boolean): () => void {
  const onKeyDown = safe((event: KeyboardEvent) => {
    if (event.key === 'Escape' && state.dragCancel.current?.()) {
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    const action = shortcutAction(event, state.mode.value, enabled)
    if (!action) {
      if (fromHost(event)) {
        relay(event, () => cloneKey(event))
        return
      }
      if (pageEscape(event) && pageEscapeHandled(state)) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (action === 'toggle') state.toggleMode()
    else if (action === 'pins') state.togglePins()
    else state.leaveMode()
  })
  window.addEventListener('keydown', onKeyDown, true)
  return () => window.removeEventListener('keydown', onKeyDown, true)
}
