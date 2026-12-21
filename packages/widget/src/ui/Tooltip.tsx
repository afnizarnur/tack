import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { safe } from '../sync'
import { touchActive } from '../touch'
import { Keys } from './Keys'
import { TIP_EDGE as EDGE, TIP_GAP as GAP } from './metrics'

export const TOOLTIP_DELAY_MS = 400
const INSTANT_WITHIN_MS = 300

let lastHidden = 0

function focusVisible(target: EventTarget | null): boolean {
  try {
    return target instanceof Element && target.matches(':focus-visible')
  } catch {
    return false
  }
}

export type TipSide = 'top' | 'bottom'

function place(wrap: HTMLElement, tip: HTMLElement, side: TipSide) {
  const anchor = (wrap.firstElementChild as HTMLElement | null) ?? wrap
  const a = anchor.getBoundingClientRect()
  const width = tip.offsetWidth
  const height = tip.offsetHeight
  const above = a.top - GAP - height
  const below = a.top + a.height + GAP
  let top = side === 'top' ? above : below
  if (side === 'top' && above < EDGE) top = below
  if (side === 'bottom' && below + height > innerHeight - EDGE) top = above
  const centre = a.left + a.width / 2 - width / 2
  const left = Math.max(EDGE, Math.min(centre, innerWidth - EDGE - width))
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
}

export function Tip({
  label,
  keys,
  side = 'top',
  id,
  children,
}: {
  label: ComponentChildren
  keys?: string[]
  side?: TipSide
  id?: string
  children: ComponentChildren
}) {
  const [shown, setShown] = useState(false)
  const [instant, setInstant] = useState(false)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)
  const timer = useRef(0)

  function clear() {
    clearTimeout(timer.current)
    timer.current = 0
  }

  function show(now: boolean) {
    clear()
    if (touchActive.value) return
    if (now) {
      setInstant(Date.now() - lastHidden < INSTANT_WITHIN_MS)
      setShown(true)
      return
    }
    if (Date.now() - lastHidden < INSTANT_WITHIN_MS) {
      setInstant(true)
      setShown(true)
      return
    }
    timer.current = window.setTimeout(
      safe(() => {
        timer.current = 0
        setInstant(false)
        setShown(true)
      }),
      TOOLTIP_DELAY_MS,
    )
  }

  function hide() {
    clear()
    setShown((was) => {
      if (was) lastHidden = Date.now()
      return false
    })
  }

  useEffect(() => clear, [])

  useEffect(() => {
    if (!shown) return
    const root = wrapRef.current?.getRootNode()
    if (!root) return
    const onKey = safe((event: Event) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') hide()
    })
    root.addEventListener('keydown', onKey, true)
    return () => root.removeEventListener('keydown', onKey, true)
  }, [shown])

  useLayoutEffect(() => {
    if (shown && wrapRef.current && tipRef.current) place(wrapRef.current, tipRef.current, side)
  }, [shown, side])

  return (
    <span
      class="tip-wrap"
      ref={wrapRef}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') show(false)
      }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onPointerUp={(event) => {
        if (event.pointerType === 'mouse') show(false)
      }}
      onFocusIn={(event) => {
        if (focusVisible(event.target)) show(true)
      }}
      onFocusOut={hide}
    >
      {children}
      <span
        id={id}
        ref={tipRef}
        class="tooltip"
        role="tooltip"
        hidden={!shown}
        data-instant={instant ? '' : undefined}
      >
        <span>{label}</span>
        {keys && keys.length > 0 && <Keys keys={keys} class="tip-keys" />}
      </span>
    </span>
  )
}
