import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { anchorTarget } from '../anchor/build'
import { isInsideStetRoot, selectorFor } from '../anchor/selector'
import { raiseHost } from '../host'
import { clipCodePoints, safeText } from '../sanitize'
import type { State } from '../state'
import { safe } from '../sync'
import { LABEL_ROOM } from './metrics'

const LABEL_TEXT = 24
const SWALLOWED = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'dblclick',
  'auxclick',
  'contextmenu',
] as const

type Hover = { el: Element; rect: DOMRect; tag: string; text: string }

function targetAt(x: number, y: number): Element | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (isInsideStetRoot(el)) continue
    const target = anchorTarget(el)
    if (target.localName === 'html' || target.localName === 'body') return null
    return selectorFor(target) ? target : null
  }
  return null
}

function labelText(el: Element): string {
  const text = safeText(el)
  const clipped = clipCodePoints(text, LABEL_TEXT)
  return clipped.length < text.length ? `${clipped.trimEnd()}…` : clipped
}

function swallow(event: Event) {
  event.preventDefault()
  event.stopPropagation()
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

  useLayoutEffect(() => {
    raiseHost()
    const layer = layerRef.current
    if (!layer) return
    const onMove = safe((event: PointerEvent) => {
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
      if (el) state.pick(el, event.clientX, event.clientY)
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
