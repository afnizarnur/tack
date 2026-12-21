import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'
import { safe } from '../sync'

type Resolve = (view: HTMLElement) => HTMLElement | null | undefined
type Held = {
  el: Element
  comment: string | null
  inReply: boolean
  emoji: string | null
  row: Element | null
}
type Pending = { resolve: Resolve; wait: boolean; until: number }
export type ReactionPick = { emoji: string; keyboard: boolean; on: boolean }

export const PENDING_FOCUS_MS = 1000
const STILL = { preventScroll: true }
const HOST = 'stet-root'

type FocusDocument = Pick<Document, 'activeElement' | 'body' | 'documentElement'>

const TEXT_FIELDS = new Set(['input', 'textarea', 'select'])

function isTextField(el: Element): boolean {
  if (TEXT_FIELDS.has(el.localName)) return true
  return el instanceof HTMLElement && el.isContentEditable
}

export function canFocus(within?: Node | null, doc: FocusDocument = document): boolean {
  const active = doc.activeElement
  if (!active || active === doc.body || active === doc.documentElement) return true
  if (active.localName !== HOST) return false
  const inner = active.shadowRoot?.activeElement
  if (!inner) return true
  if (inner !== within && isTextField(inner)) return false
  return !!within && within.getRootNode() === active.shadowRoot
}

function onHostPage(): boolean {
  const active = document.activeElement
  return !canFocus() && active?.localName !== HOST
}

function rootOf(view: HTMLElement): Document | ShadowRoot {
  return view.getRootNode() as Document | ShadowRoot
}

function held(view: HTMLElement | null): Held | null {
  if (!view) return null
  const el = rootOf(view).activeElement
  if (!el || !view.contains(el)) return null
  return {
    el,
    comment: el.closest('[data-comment]')?.getAttribute('data-comment') ?? null,
    inReply: !!el.closest('.reply'),
    emoji: el.classList.contains('emoji') ? el.getAttribute('aria-label') : null,
    row: el.closest('.thread-item')?.querySelector('.thread-row') ?? null,
  }
}

function dialogOf(view: HTMLElement): HTMLElement | null {
  return view.closest<HTMLElement>('[role="dialog"]')
}

function focusInside(view: HTMLElement): boolean {
  const active = rootOf(view).activeElement
  return !!active && !!dialogOf(view)?.contains(active)
}

export function focusLost(view: HTMLElement): boolean {
  return !rootOf(view).activeElement?.isConnected && canFocus()
}

export function inComment(view: HTMLElement, id: string, selector: string): HTMLElement | null {
  return view.querySelector<HTMLElement>(`[data-comment="${CSS.escape(id)}"] ${selector}`)
}

function rescue(view: HTMLElement, was: Held, pick: ReactionPick | null): HTMLElement | null {
  if (was.row?.isConnected) return was.row as HTMLElement
  if (was.comment) {
    if (was.emoji && pick?.keyboard && pick.on && pick.emoji === was.emoji) {
      const chip = Array.from(
        view.querySelectorAll<HTMLElement>(
          `[data-comment="${CSS.escape(was.comment)}"] .chip.mine`,
        ),
      ).find((c) => c.getAttribute('aria-label')?.startsWith(`${was.emoji} `))
      if (chip) return chip
    }
    const add = inComment(view, was.comment, '.add-reaction')
    if (add) return add
  }
  if (was.inReply) return view.querySelector<HTMLElement>('.reply-field')
  return null
}

export function useFocusKeeper(viewRef: { current: HTMLElement | null }) {
  const pending = useRef<Pending | null>(null)
  const timer = useRef(0)
  const last = useRef<Held | null>(null)
  const pick = useRef<ReactionPick | null>(null)
  last.current = held(viewRef.current)

  function drop() {
    pending.current = null
    clearTimeout(timer.current)
  }

  function apply(view: HTMLElement): boolean {
    const next = pending.current
    if (!next) return false
    if (Date.now() > next.until || onHostPage()) {
      drop()
      return false
    }
    if (!focusLost(view)) return false
    const el = next.resolve(view)
    if (!el) return false
    drop()
    el.focus(STILL)
    return true
  }

  useEffect(() => {
    const onFocusIn = safe((event: FocusEvent) => {
      const target = event.target
      if (pending.current && !(target instanceof Element && target.localName === HOST)) drop()
    })
    document.addEventListener('focusin', onFocusIn, true)
    return () => {
      document.removeEventListener('focusin', onFocusIn, true)
      clearTimeout(timer.current)
    }
  }, [])

  useLayoutEffect(() => {
    const view = viewRef.current
    if (!view || apply(view)) return
    if (pending.current && !pending.current.wait) drop()
    const was = last.current
    if (!was || was.el.isConnected || !focusLost(view)) return
    const target = rescue(view, was, pick.current) ?? dialogOf(view)
    target?.focus(STILL)
  })

  function focusSoon(resolve: Resolve, wait = false) {
    drop()
    const view = viewRef.current
    if (!view || !focusInside(view)) return
    pending.current = { resolve, wait, until: Date.now() + PENDING_FOCUS_MS }
    timer.current = window.setTimeout(safe(drop), PENDING_FOCUS_MS)
    apply(view)
  }

  return { focusSoon, dropFocus: drop, pick }
}
