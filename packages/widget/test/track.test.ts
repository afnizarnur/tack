import type { Anchor } from '@stet/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clusterPins, pinPoint, startTracking } from '../src/track'

const anchor = (offsetX: number, offsetY: number): Anchor => ({
  selector: 'div',
  text: '',
  index: 0,
  offsetX,
  offsetY,
})

function box(el: Element, left: number, top: number, width: number, height: number) {
  const rect = {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }
  el.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  el.getClientRects = () =>
    (width > 0 || height > 0 ? [el.getBoundingClientRect()] : []) as unknown as DOMRectList
}

afterEach(() => {
  document.body.innerHTML = ''
  document.querySelector('stet-root')?.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('clusterPins', () => {
  it('merges pins within the radius into one at their centre', () => {
    expect(
      clusterPins([
        { id: 'a', x: 10, y: 10 },
        { id: 'b', x: 18, y: 12 },
        { id: 'c', x: 200, y: 200 },
      ]),
    ).toEqual([
      { ids: ['a', 'b'], x: 14, y: 11 },
      { ids: ['c'], x: 200, y: 200 },
    ])
  })

  it('merges three mutually close pins into one', () => {
    expect(
      clusterPins([
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 6, y: 0 },
        { id: 'c', x: 3, y: 6 },
      ]),
    ).toEqual([{ ids: ['a', 'b', 'c'], x: 3, y: 2 }])
  })

  it('gives a chain one deterministic cluster whatever the input order', () => {
    const a = { id: 'a', x: 0, y: 0 }
    const b = { id: 'b', x: 12, y: 0 }
    const c = { id: 'c', x: 24, y: 0 }
    expect(clusterPins([a, b, c])).toEqual([{ ids: ['a', 'b', 'c'], x: 12, y: 0 }])
    expect(clusterPins([a, c, b])).toEqual([{ ids: ['a', 'c', 'b'], x: 12, y: 0 }])
    expect(clusterPins([c, a, b])).toEqual([{ ids: ['c', 'a', 'b'], x: 12, y: 0 }])
  })

  it('keeps pins exactly beyond the radius apart and honours a custom radius', () => {
    const points = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 15, y: 0 },
    ]
    expect(clusterPins(points)).toHaveLength(2)
    expect(clusterPins(points, 20)).toEqual([{ ids: ['a', 'b'], x: 7.5, y: 0 }])
    expect(clusterPins([])).toEqual([])
  })
})

describe('pinPoint', () => {
  it('places the point at the anchor offsets inside the element box', () => {
    const el = document.createElement('div')
    document.body.append(el)
    box(el, 100, 50, 200, 100)
    expect(pinPoint(anchor(50, 50), el)).toEqual({ x: 200, y: 100, visible: true })
    expect(pinPoint(anchor(0, 100), el)).toEqual({ x: 100, y: 150, visible: true })
  })

  it('is not visible for an element with no box', () => {
    const el = document.createElement('div')
    document.body.append(el)
    box(el, 0, 0, 0, 0)
    expect(pinPoint(anchor(50, 50), el).visible).toBe(false)
  })

  it('is not visible when the element has visibility hidden from an ancestor', () => {
    const parent = document.createElement('div')
    parent.style.visibility = 'hidden'
    const el = document.createElement('div')
    parent.append(el)
    document.body.append(parent)
    box(el, 10, 10, 50, 50)
    expect(pinPoint(anchor(50, 50), el).visible).toBe(false)
  })

  it('is not visible when a scrolling ancestor clips the point, and visible when it does not', () => {
    const scroller = document.createElement('div')
    scroller.style.overflow = 'auto'
    const el = document.createElement('p')
    scroller.append(el)
    document.body.append(scroller)
    box(scroller, 0, 0, 300, 200)
    box(el, 20, 250, 100, 40)
    expect(pinPoint(anchor(50, 50), el)).toEqual({ x: 70, y: 270, visible: false })
    box(el, 20, 150, 100, 40)
    expect(pinPoint(anchor(50, 50), el)).toEqual({ x: 70, y: 170, visible: true })
  })

  it('stays visible when the point is only outside the viewport', () => {
    const el = document.createElement('div')
    document.body.append(el)
    box(el, 100, 5000, 200, 100)
    expect(pinPoint(anchor(50, 50), el)).toEqual({ x: 200, y: 5050, visible: true })
  })
})

describe('startTracking', () => {
  function frames() {
    const queue: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.push(cb)
      return queue.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    return {
      run() {
        const batch = queue.splice(0)
        for (const cb of batch) cb(0)
        return batch.length
      },
    }
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('calls back at most once per frame for many scroll events', async () => {
    const raf = frames()
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    expect(raf.run()).toBe(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    stop()
  })

  it('counts scrolls of inner elements', async () => {
    const raf = frames()
    const scroller = document.createElement('div')
    document.body.append(scroller)
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    scroller.dispatchEvent(new Event('scroll'))
    raf.run()
    expect(onChange).toHaveBeenCalledTimes(1)
    stop()
  })

  it('reacts to page mutations as structural changes', async () => {
    const raf = frames()
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    document.body.append(document.createElement('section'))
    await settle()
    raf.run()
    expect(onChange).toHaveBeenCalledWith(true)
    stop()
  })

  it('ignores mutations inside <stet-root> so its own renders never loop', async () => {
    const raf = frames()
    const host = document.createElement('stet-root')
    document.documentElement.append(host)
    const inner = document.createElement('div')
    host.append(inner)
    const shadow = host.attachShadow({ mode: 'open' })
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    for (let i = 0; i < 3; i++) {
      inner.append(document.createElement('span'))
      inner.setAttribute('data-n', String(i))
      host.setAttribute('data-n', String(i))
      shadow.append(document.createElement('b'))
      await settle()
    }
    host.remove()
    document.documentElement.append(host)
    await settle()
    expect(raf.run()).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
    stop()
  })

  it('does no work while the tab is hidden and catches up when shown', async () => {
    const raf = frames()
    let state: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state)
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    state = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('scroll'))
    document.body.append(document.createElement('div'))
    await settle()
    expect(raf.run()).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
    state = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    raf.run()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(true)
    stop()
  })

  it('removes every listener and observer on teardown', async () => {
    const raf = frames()
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    stop()
    onChange.mockClear()
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('visibilitychange'))
    document.body.append(document.createElement('div'))
    await settle()
    expect(raf.run()).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
  })
})
