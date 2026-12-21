import type { Mode, State } from './state'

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
): 'toggle' | 'leave' | null {
  if (event.repeat || event.isComposing) return null
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return null
  if (isTextTarget(event.composedPath()[0])) return null
  if (event.key === 'Escape') return mode === 'comment' ? 'leave' : null
  if (enabled && (event.key === 'c' || event.key === 'C')) return 'toggle'
  return null
}

export function pageEscape(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.repeat || event.isComposing) return false
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false
  const path = event.composedPath()
  if (path.some((node) => node instanceof Element && node.localName === 'stet-root')) return false
  return !isTextTarget(path[0])
}

export function installShortcut(state: State, enabled: boolean): () => void {
  function onKeyDown(event: KeyboardEvent) {
    try {
      const action = shortcutAction(event, state.mode.value, enabled)
      if (!action) {
        if (pageEscape(event) && state.escape()) {
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }
      event.preventDefault()
      event.stopPropagation()
      if (action === 'toggle') state.toggleMode()
      else state.leaveMode()
    } catch {}
  }
  window.addEventListener('keydown', onKeyDown, true)
  return () => window.removeEventListener('keydown', onKeyDown, true)
}
