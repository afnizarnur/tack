import { useEffect, useRef, useState } from 'preact/hooks'
import { safe } from '../sync'
import { isTouchPointer } from '../touch'
import { PIN_SIZE, TAP_SLOP } from './metrics'

const MOUSE_SLOP = 4

type Point = { x: number; y: number }
export type Dragging = Point & { id: string }

type Press = {
  id: string
  pointerId: number
  start: Point
  grab: Point
  slop: number
  last: Point | null
}

export type PinDrag = {
  dragging: Dragging | null
  cancel(): boolean
  bind(id: string, tip: Point): PinHandlers
}

type PinHandlers = {
  onPointerDown(event: PointerEvent): void
  onPointerMove(event: PointerEvent): void
  onPointerUp(event: PointerEvent): void
  onPointerCancel(): void
  onClickCapture(event: MouseEvent): void
}

function insideWindow({ x, y }: Point): Point {
  return {
    x: Math.max(0, Math.min(x, innerWidth - PIN_SIZE)),
    y: Math.max(PIN_SIZE, Math.min(y, innerHeight - 1)),
  }
}

export function usePinDrag(onDrop: (id: string, x: number, y: number) => void): PinDrag {
  const [dragging, setDragging] = useState<Dragging | null>(null)
  const press = useRef<Press | null>(null)
  const swallowClick = useRef(false)
  const drop = useRef(onDrop)
  drop.current = onDrop

  const release = () => {
    swallowClick.current = true
    setTimeout(
      safe(() => {
        swallowClick.current = false
      }),
      0,
    )
  }

  const cancel = useRef((): boolean => {
    const active = press.current?.last != null
    press.current = null
    setDragging(null)
    return active
  }).current

  useEffect(() => () => void cancel(), [])

  return {
    dragging,
    cancel,
    bind: (id, tip) => ({
      onPointerDown(event) {
        swallowClick.current = false
        if (event.button !== 0 || !event.isPrimary) return
        const start = { x: event.clientX, y: event.clientY }
        press.current = {
          id,
          pointerId: event.pointerId,
          start,
          grab: { x: start.x - tip.x, y: start.y - tip.y },
          slop: isTouchPointer(event) ? TAP_SLOP : MOUSE_SLOP,
          last: null,
        }
        ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
      },
      onPointerMove(event) {
        const held = press.current
        if (!held || held.pointerId !== event.pointerId) return
        if ((event.buttons & 1) === 0) {
          cancel()
          return
        }
        const moved = Math.hypot(event.clientX - held.start.x, event.clientY - held.start.y)
        if (!held.last && moved < held.slop) return
        held.last = insideWindow({
          x: event.clientX - held.grab.x,
          y: event.clientY - held.grab.y,
        })
        setDragging({ id: held.id, ...held.last })
      },
      onPointerUp(event) {
        const held = press.current
        if (!held) {
          release()
          return
        }
        if (held.pointerId !== event.pointerId) return
        press.current = null
        if (!held.last) return
        release()
        setDragging(null)
        drop.current(held.id, held.last.x, held.last.y)
      },
      onPointerCancel() {
        cancel()
      },
      onClickCapture(event) {
        if (!swallowClick.current) return
        swallowClick.current = false
        event.preventDefault()
        event.stopImmediatePropagation()
      },
    }),
  }
}
