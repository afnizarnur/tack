import { useLayoutEffect } from 'preact/hooks'
import { SCROLL_AREA } from '../host'

const LONGEST_MS = 700
const LOOKUPS = ['data-ids', 'data-thread', SCROLL_AREA]

let byKey = false

export function installInput(): () => void {
  const onKey = () => {
    byKey = true
  }
  const onPointer = () => {
    byKey = false
  }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('pointerdown', onPointer, true)
  return () => {
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('pointerdown', onPointer, true)
  }
}

export function still(el: HTMLElement | null): void {
  if (el && byKey) el.dataset.still = ''
}

export function leave(el: HTMLElement | null, layer: Element | null, always = false): void {
  if (!el || !layer || 'gone' in el.dataset || (byKey && !always)) return
  const copy = el.cloneNode(true) as HTMLElement
  for (const name of ['role', 'aria-label', 'tabindex', 'data-still']) copy.removeAttribute(name)
  copy.setAttribute('aria-hidden', 'true')
  copy.setAttribute('inert', '')
  copy.classList.add('leaving')
  for (const tip of copy.querySelectorAll('.tooltip')) tip.remove()
  const fields = copy.querySelectorAll('textarea')
  el.querySelectorAll('textarea').forEach((field, i) => {
    fields[i].value = field.value
  })
  layer.append(copy)
  const areas = copy.querySelectorAll(`[${SCROLL_AREA}]`)
  el.querySelectorAll(`[${SCROLL_AREA}]`).forEach((area, i) => {
    areas[i].scrollTop = area.scrollTop
  })
  for (const part of [copy, ...copy.querySelectorAll('*')]) {
    for (const name of LOOKUPS) part.removeAttribute(name)
  }
  const remove = () => copy.remove()
  const timer = setTimeout(remove, LONGEST_MS)
  copy.addEventListener('animationend', (event) => {
    if (!(event.target instanceof Element) || !event.target.matches('.leaving, .leaving > .bubble'))
      return
    clearTimeout(timer)
    remove()
  })
}

const layerFor = (el: HTMLElement | null) =>
  el?.closest('.app')?.querySelector(':scope > .leaving-layer') ?? null

export function useLeave(
  ref: { current: HTMLElement | null },
  closed: () => boolean,
  always = false,
): void {
  useLayoutEffect(() => {
    still(ref.current)
    return () => {
      if (closed()) leave(ref.current, layerFor(ref.current), always)
    }
  }, [])
}
