import { currentHost, raiseHost } from './host'
import { safe } from './sync'
import { canFocus } from './ui/focus'

const TRAPS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]'
const TEXT_FIELDS = new Set(['input', 'textarea', 'select'])
const WATCHED = ['open', 'inert', 'hidden', 'style', 'class', 'aria-modal', 'role']
const LAYOUT_ONLY = new Set(['hidden', 'style', 'class'])

export function isModal(el: Element): boolean {
  try {
    return el.matches(':modal')
  } catch {
    return false
  }
}

export function openModals(doc: ParentNode): Element[] {
  return Array.from(doc.querySelectorAll('dialog[open]')).filter(isModal)
}

export function topmost<T>(open: T[], order: (item: T) => number): T | null {
  let best: T | null = null
  let bestOrder = Number.NEGATIVE_INFINITY
  for (const item of open) {
    const at = order(item)
    if (at >= bestOrder) {
      best = item
      bestOrder = at
    }
  }
  return best
}

export function trackOpened(
  opened: Map<Element, number>,
  modals: Element[],
  next: () => number,
): void {
  const live = new Set(modals)
  for (const el of opened.keys()) if (!live.has(el)) opened.delete(el)
  for (const modal of modals) if (!opened.has(modal)) opened.set(modal, next())
}

export function isInert(el: Element): boolean {
  return !!el.closest('[inert]')
}

function shown(el: Element): boolean {
  return el.isConnected && !el.closest('[hidden]') && el.getClientRects().length > 0
}

export function trapDialog(doc: ParentNode): Element | null {
  const found = Array.from(doc.querySelectorAll(TRAPS)).filter(
    (el) => el.localName !== 'stet-root' && !isInert(el) && shown(el),
  )
  return found[found.length - 1] ?? null
}

function typingIn(host: HTMLElement): boolean {
  if (document.activeElement !== host) return false
  const inner = host.shadowRoot?.activeElement
  if (!inner) return false
  return (
    TEXT_FIELDS.has(inner.localName) || (inner instanceof HTMLElement && inner.isContentEditable)
  )
}

function release(host: HTMLElement) {
  if (host.hasAttribute('inert')) host.removeAttribute('inert')
  if (host.hasAttribute('aria-hidden')) host.removeAttribute('aria-hidden')
}

export function startDialogWatch(): () => void {
  const opened = new Map<Element, number>()
  let sequence = 0
  let held: Element | null = null
  let waiting = false

  function wanted(host: HTMLElement): Element {
    const modals = openModals(document)
    trackOpened(opened, modals, () => ++sequence)
    const modal = topmost(modals, (el) => opened.get(el) ?? 0)
    if (modal) {
      held = null
      return modal
    }
    if (held && shown(held) && !isInert(held) && document.querySelector('[inert]')) return held
    held = null
    const parked = host.isConnected && host.parentElement === document.documentElement
    if (parked && isInert(host)) {
      held = trapDialog(document)
      if (held) return held
    }
    return document.documentElement
  }

  function leaving(host: HTMLElement): boolean {
    const parent = host.parentElement
    if (!host.isConnected || !parent || parent === document.documentElement) return false
    return parent !== held && !(parent.localName === 'dialog' && isModal(parent))
  }

  function concerns(record: MutationRecord, host: HTMLElement): boolean {
    if (record.type === 'attributes') {
      if (!LAYOUT_ONLY.has(record.attributeName ?? '')) return true
      return !!held && record.target.contains(held)
    }
    if (!host.isConnected || (held && !held.isConnected)) return true
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (!(node instanceof Element) || node === host) continue
      if (node.localName === 'dialog' || node.getElementsByTagName('dialog').length > 0) return true
    }
    return false
  }

  const onMutations = safe((records: MutationRecord[]) => {
    const host = currentHost()
    if (host && records.some((record) => concerns(record, host))) sync()
  })

  const sync = safe(() => {
    const host = currentHost()
    if (!host) return
    const target = wanted(host)
    if (host.isConnected && host.parentElement === target) {
      if (target !== document.documentElement) release(host)
      return
    }
    if (host.isConnected && typingIn(host) && !leaving(host)) {
      waiting = true
      return
    }
    waiting = false
    const root = host.shadowRoot
    const focused = root?.activeElement
    target.appendChild(host)
    if (target !== document.documentElement) release(host)
    raiseHost()
    if (focused instanceof HTMLElement && focused.isConnected && root?.activeElement !== focused) {
      if (canFocus(focused)) focused.focus({ preventScroll: true })
    }
  })

  const observer = new MutationObserver(onMutations)
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: WATCHED,
  })
  const onClose = safe(() => queueMicrotask(sync))
  const onFocusOut = safe(() => {
    if (waiting) queueMicrotask(sync)
  })
  document.addEventListener('close', onClose, true)
  document.addEventListener('cancel', onClose, true)
  const root = currentHost()?.shadowRoot
  root?.addEventListener('focusout', onFocusOut)
  sync()
  return () => {
    observer.disconnect()
    document.removeEventListener('close', onClose, true)
    document.removeEventListener('cancel', onClose, true)
    root?.removeEventListener('focusout', onFocusOut)
    opened.clear()
  }
}
