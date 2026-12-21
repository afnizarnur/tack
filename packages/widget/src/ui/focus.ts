import { useLayoutEffect, useRef } from 'preact/hooks'

type Resolve = (view: HTMLElement) => HTMLElement | null | undefined
type Held = {
  el: Element
  comment: string | null
  inReply: boolean
  emoji: string | null
  row: Element | null
}
export type Pick = { emoji: string; keyboard: boolean; on: boolean }

const STILL = { preventScroll: true }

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

export function focusLost(view: HTMLElement): boolean {
  const active = rootOf(view).activeElement
  return !active?.isConnected || active === view.ownerDocument.body
}

export function inComment(view: HTMLElement, id: string, selector: string): HTMLElement | null {
  return view.querySelector<HTMLElement>(`[data-comment="${CSS.escape(id)}"] ${selector}`)
}

function rescue(view: HTMLElement, was: Held, pick: Pick | null): HTMLElement | null {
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
  const pending = useRef<{ resolve: Resolve; wait: boolean } | null>(null)
  const last = useRef<Held | null>(null)
  const pick = useRef<Pick | null>(null)
  last.current = held(viewRef.current)

  function apply(view: HTMLElement): boolean {
    const next = pending.current
    if (!next || !focusLost(view)) return false
    const el = next.resolve(view)
    if (!el) return false
    pending.current = null
    el.focus(STILL)
    return true
  }

  useLayoutEffect(() => {
    const view = viewRef.current
    if (!view || apply(view)) return
    if (pending.current && !pending.current.wait) pending.current = null
    const was = last.current
    if (!was || was.el.isConnected || !focusLost(view)) return
    const target = rescue(view, was, pick.current) ?? view.closest<HTMLElement>('[role="dialog"]')
    target?.focus(STILL)
  })

  function focusSoon(resolve: Resolve, wait = false) {
    pending.current = { resolve, wait }
    if (viewRef.current) apply(viewRef.current)
  }

  return { focusSoon, pick }
}
