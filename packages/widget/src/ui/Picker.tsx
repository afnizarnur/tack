import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { anchorTarget } from '../anchor/build'
import { isInsideTackRoot, selectorFor } from '../anchor/selector'
import { raiseHost } from '../host'
import { clipCodePoints, safeText } from '../sanitize'
import type { State } from '../state'
import { safe } from '../sync'
import { isTap, isTouchPointer, type PointerMark } from '../touch'
import { LABEL_ROOM } from './metrics'

const LABEL_TEXT = 24
const SWALLOWED = ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu'] as const

type Hover = { el: Element; rect: DOMRect; tag: string; text: string }

export function targetAt(x: number, y: number): Element | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (isInsideTackRoot(el)) continue
    const target = anchorTarget(el)
    if (target.localName === 'html' || target.localName === 'body') return null
    return selectorFor(target) ? target : null
  }
  return null
}

export function labelText(el: Element): string {
  const text = safeText(el)
  const clipped = clipCodePoints(text, LABEL_TEXT)
  return clipped.length < text.length ? `${clipped.trimEnd()}…` : clipped
}

function swallow(event: Event) {
  event.preventDefault()
  event.stopPropagation()
}

export function useTapPicking(
  layerRef: { current: HTMLElement | null },
  onTap: (x: number, y: number) => void,
  active = true,
) {
  const tapRef = useRef(onTap)
  tapRef.current = onTap
  useLayoutEffect(() => {
    const layer = layerRef.current
    if (!layer || !active) return
    let down: (PointerMark & { id: number }) | null = null
    let scrolled = false
    let tap: { x: number; y: number } | null = null
    const run = () => {
      const at = tap
      tap = null
      if (at) tapRef.current(at.x, at.y)
    }
    const onDown = safe((event: PointerEvent) => {
      swallow(event)
      tap = null
      if (!isTouchPointer(event)) return
      down = { x: event.clientX, y: event.clientY, t: event.timeStamp, id: event.pointerId }
      scrolled = false
    })
    const onUp = safe((event: PointerEvent) => {
      swallow(event)
      const start = down
      down = null
      if (!start || start.id !== event.pointerId) return
      const up = { x: event.clientX, y: event.clientY, t: event.timeStamp }
      if (isTap(start, up, scrolled)) tap = { x: up.x, y: up.y }
    })
    const onCancel = safe(() => {
      down = null
      tap = null
    })
    const onTouchEnd = safe((event: TouchEvent) => {
      if (!tap) return
      if (event.cancelable) event.preventDefault()
      run()
    })
    const onScroll = safe(() => {
      if (down) scrolled = true
    })
    const onClick = safe((event: MouseEvent) => {
      if (!tap && !isTouchPointer(event as PointerEvent)) return
      swallow(event)
      event.stopImmediatePropagation()
      run()
    })
    layer.addEventListener('pointerdown', onDown)
    layer.addEventListener('pointerup', onUp)
    layer.addEventListener('pointercancel', onCancel)
    layer.addEventListener('touchend', onTouchEnd, { passive: false })
    layer.addEventListener('click', onClick)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      layer.removeEventListener('pointerdown', onDown)
      layer.removeEventListener('pointerup', onUp)
      layer.removeEventListener('pointercancel', onCancel)
      layer.removeEventListener('touchend', onTouchEnd)
      layer.removeEventListener('click', onClick)
      window.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [active])
}

export function Picker({ state }: { state: State }) {
  const [hover, setHover] = useState<Hover | null>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const frame = useRef(0)
  const layerRef = useRef<HTMLDivElement>(null)

  function measure() {
    frame.current = 0
    try {
      const at = pointer.current
      const el = at && targetAt(at.x, at.y)
      if (!el) return setHover(null)
      setHover((prev) =>
        prev && prev.el === el
          ? { ...prev, rect: el.getBoundingClientRect() }
          : { el, rect: el.getBoundingClientRect(), tag: el.localName, text: labelText(el) },
      )
    } catch {
      setHover(null)
    }
  }

  const safeMeasure = safe(measure)

  function schedule() {
    if (!frame.current) frame.current = requestAnimationFrame(safeMeasure)
  }

  useTapPicking(layerRef, (x, y) => {
    const el = targetAt(x, y)
    if (el || state.placing.value) state.pick(el, x, y)
  })

  useLayoutEffect(() => {
    raiseHost()
    const layer = layerRef.current
    if (!layer) return
    const onMove = safe((event: PointerEvent) => {
      if (isTouchPointer(event)) return
      pointer.current = { x: event.clientX, y: event.clientY }
      schedule()
    })
    const onLeave = safe(() => {
      pointer.current = null
      schedule()
    })
    const onClick = safe((event: MouseEvent) => {
      swallow(event)
      const el = targetAt(event.clientX, event.clientY)
      if (el || state.placing.value) state.pick(el, event.clientX, event.clientY)
    })
    const onChange = safe(() => schedule())
    layer.addEventListener('pointermove', onMove)
    layer.addEventListener('pointerleave', onLeave)
    layer.addEventListener('click', onClick)
    for (const type of SWALLOWED) layer.addEventListener(type, swallow)
    window.addEventListener('scroll', onChange, { capture: true, passive: true })
    window.addEventListener('resize', onChange, { passive: true })
    return () => {
      layer.removeEventListener('pointermove', onMove)
      layer.removeEventListener('pointerleave', onLeave)
      layer.removeEventListener('click', onClick)
      for (const type of SWALLOWED) layer.removeEventListener(type, swallow)
      window.removeEventListener('scroll', onChange, { capture: true })
      window.removeEventListener('resize', onChange)
      cancelAnimationFrame(frame.current)
    }
  }, [state])

  const rect = hover?.rect
  return (
    <>
      <div class="layer" ref={layerRef} />
      {hover && rect && (
        <div
          class="outline"
          style={{
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
          }}
        >
          <div class={rect.top < LABEL_ROOM ? 'label inside' : 'label'}>
            <span class="tag">{hover.tag}</span>
            {hover.text && '  '}
            {hover.text && <span class="text">{hover.text}</span>}
          </div>
        </div>
      )}
    </>
  )
}
