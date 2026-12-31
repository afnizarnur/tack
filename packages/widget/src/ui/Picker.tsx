import { useLayoutEffect, useRef } from 'preact/hooks'
import { anchorTarget } from '../anchor/build'
import { isInsideTackRoot, selectorFor } from '../anchor/selector'
import { raiseHost } from '../host'
import type { State } from '../state'
import { safe } from '../sync'
import { isTap, isTouchPointer, type PointerMark } from '../touch'
import { LooseBubble, pinColor } from './LoosePin'
import { pinTransform } from './Pins'

const SWALLOWED = ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu'] as const

export function targetAt(x: number, y: number): Element | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (isInsideTackRoot(el)) continue
    const target = anchorTarget(el)
    if (target.localName === 'html' || target.localName === 'body') return null
    return selectorFor(target) ? target : null
  }
  return null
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
  const layerRef = useRef<HTMLDivElement>(null)
  const pinRef = useRef<HTMLSpanElement>(null)
  const placing = state.placing.value
  const moving = placing ? state.threads.value.find((t) => t.id === placing) : null
  const person = moving ? moving.createdBy : state.me.value
  const agent = !!moving?.createdBy.isAgent

  useTapPicking(layerRef, (x, y) => state.pick(targetAt(x, y), x, y))

  useLayoutEffect(() => {
    raiseHost()
    const layer = layerRef.current
    const pin = pinRef.current
    if (!layer || !pin) return
    // The mouse cursor only goes away while the pin is there to take its place.
    const show = (on: boolean) => {
      pin.hidden = !on
      layer.classList.toggle('following', on)
    }
    const onMove = safe((event: PointerEvent) => {
      if (isTouchPointer(event)) return show(false)
      pin.style.transform = pinTransform(event.clientX, event.clientY)
      show(true)
    })
    const onLeave = safe(() => show(false))
    const onClick = safe((event: MouseEvent) => {
      swallow(event)
      state.pick(targetAt(event.clientX, event.clientY), event.clientX, event.clientY)
    })
    layer.addEventListener('pointerover', onMove)
    layer.addEventListener('pointermove', onMove)
    layer.addEventListener('pointerleave', onLeave)
    layer.addEventListener('click', onClick)
    for (const type of SWALLOWED) layer.addEventListener(type, swallow)
    return () => {
      layer.removeEventListener('pointerover', onMove)
      layer.removeEventListener('pointermove', onMove)
      layer.removeEventListener('pointerleave', onLeave)
      layer.removeEventListener('click', onClick)
      for (const type of SWALLOWED) layer.removeEventListener(type, swallow)
    }
  }, [state])

  return (
    <>
      <div class="layer" ref={layerRef} />
      <span
        ref={pinRef}
        class={agent ? 'pin follow agent' : 'pin follow'}
        data-color={pinColor(person)}
        aria-hidden="true"
        hidden
      >
        <LooseBubble person={person} pin={state.theme.pin} />
      </span>
    </>
  )
}
