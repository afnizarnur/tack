import type { Anchor } from '@tack/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clusterPins,
  createAnchorCache,
  FULL_PASS_MS,
  pinPoint,
  pointsMoved,
  SPOT_GRACE_MS,
  startTracking,
} from '../src/track'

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
  document.querySelector('tack-root')?.remove()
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
    expect(pinPoint(anchor(50, 50), el)).toEqual({ x: 70, y: 270, visible: false, clipped: true })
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
    const queue = new Map<number, FrameRequestCallback>()
    let next = 0
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++next, cb)
      return next
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      queue.delete(id)
    })
    return {
      run() {
        const batch = [...queue.values()]
        queue.clear()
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

  function motion() {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const panel = document.createElement('div')
    document.body.append(panel)
    const follower = { pinned: vi.fn(() => true), moved: vi.fn(() => true) }
    const onChange = vi.fn()
    return {
      panel,
      follower,
      onChange,
      advance(ms: number) {
        now += ms
      },
      fire(type: string, target: Element = panel) {
        target.dispatchEvent(new Event(type, { bubbles: true, composed: true }))
      },
    }
  }

  async function started(raf: ReturnType<typeof frames>, m: ReturnType<typeof motion>) {
    const stop = startTracking(m.onChange, m.follower)
    await settle()
    raf.run()
    m.onChange.mockClear()
    return stop
  }

  it('follows page motion frame by frame without re-measuring through onChange', async () => {
    const raf = frames()
    const m = motion()
    const stop = await started(raf, m)
    m.fire('transitionrun')
    for (let i = 0; i < 5; i++) {
      m.advance(16)
      expect(raf.run()).toBe(1)
    }
    expect(m.follower.moved).toHaveBeenCalledTimes(5)
    expect(m.onChange).not.toHaveBeenCalled()
    stop()
  })

  it('stops after two frames in a row with no pin movement', async () => {
    const raf = frames()
    const m = motion()
    const stop = await started(raf, m)
    m.follower.moved.mockReturnValueOnce(true).mockReturnValue(false)
    m.fire('animationstart')
    expect(raf.run()).toBe(1)
    expect(raf.run()).toBe(1)
    expect(raf.run()).toBe(1)
    expect(raf.run()).toBe(0)
    expect(m.follower.moved).toHaveBeenCalledTimes(3)
    stop()
  })

  it('follows a single start for at most two seconds even while pins keep moving', async () => {
    const raf = frames()
    const m = motion()
    const stop = await started(raf, m)
    m.fire('transitionrun')
    let count = 0
    while (raf.run() > 0 && count < 1000) {
      count++
      m.advance(16)
    }
    expect(count).toBeGreaterThan(100)
    expect(count).toBeLessThanOrEqual(Math.ceil(2000 / 16) + 1)
    stop()
  })

  it('an end event measures once', async () => {
    const raf = frames()
    const m = motion()
    const stop = await started(raf, m)
    m.fire('transitionend')
    expect(raf.run()).toBe(1)
    expect(raf.run()).toBe(0)
    expect(m.follower.moved).toHaveBeenCalledTimes(1)
    stop()
  })

  it('follows at most ten seconds in any sixty, then refills', async () => {
    const raf = frames()
    const m = motion()
    const stop = await started(raf, m)
    let followed = 0
    for (let start = 0; start < 10; start++) {
      m.fire('animationstart')
      while (raf.run() > 0) {
        m.advance(16)
        followed += 16
      }
    }
    expect(followed).toBeGreaterThanOrEqual(10_000)
    expect(followed).toBeLessThanOrEqual(10_100)
    m.fire('animationstart')
    m.fire('transitionend')
    expect(raf.run()).toBe(0)
    m.advance(60_000)
    m.fire('animationstart')
    expect(raf.run()).toBe(1)
    stop()
  })

  it('requests no frames for page motion when no pins are on the page', async () => {
    const raf = frames()
    const m = motion()
    m.follower.pinned.mockReturnValue(false)
    const stop = await started(raf, m)
    for (const type of ['transitionrun', 'transitionstart', 'animationstart', 'transitionend']) {
      m.fire(type)
    }
    expect(raf.run()).toBe(0)
    expect(m.follower.moved).not.toHaveBeenCalled()
    stop()
  })

  it('ignores motion inside the widget and stops listening on teardown', async () => {
    const raf = frames()
    const m = motion()
    const host = document.createElement('tack-root')
    document.body.append(host)
    const inner = document.createElement('div')
    host.attachShadow({ mode: 'open' }).append(inner)
    const stop = await started(raf, m)
    m.fire('transitionrun', inner)
    m.fire('animationend', host)
    expect(raf.run()).toBe(0)
    m.fire('transitionrun')
    stop()
    expect(raf.run()).toBe(0)
    m.fire('transitionrun')
    m.fire('transitionend')
    expect(raf.run()).toBe(0)
    expect(m.follower.moved).not.toHaveBeenCalled()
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

  it('re-measures on a page mutation and runs one full pass at most every 500 ms', async () => {
    const raf = frames()
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] })
    const tick = async (ms: number) => {
      document.body.dataset.n = String(Math.random())
      await Promise.resolve()
      await Promise.resolve()
      vi.advanceTimersByTime(ms)
      raf.run()
    }
    for (let i = 0; i < 100; i++) await tick(16)
    const full = onChange.mock.calls.filter(([f]) => f === true).length
    const light = onChange.mock.calls.filter(([f]) => f === false).length
    expect(light).toBeGreaterThanOrEqual(90)
    expect(full).toBeGreaterThanOrEqual(2)
    expect(full).toBeLessThanOrEqual(Math.ceil(1600 / FULL_PASS_MS))
    onChange.mockClear()
    vi.advanceTimersByTime(2000)
    raf.run()
    expect(onChange.mock.calls.filter(([f]) => f === true).length).toBeLessThanOrEqual(1)
    onChange.mockClear()
    vi.advanceTimersByTime(2000)
    raf.run()
    expect(onChange).not.toHaveBeenCalled()
    stop()
  })

  it('runs no full pass while the tab is hidden', async () => {
    const raf = frames()
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    document.body.append(document.createElement('div'))
    await Promise.resolve()
    await Promise.resolve()
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    onChange.mockClear()
    vi.advanceTimersByTime(3000)
    expect(raf.run()).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
    stop()
  })

  it('reacts to in-place text edits', async () => {
    const raf = frames()
    const p = document.createElement('p')
    p.textContent = 'one'
    document.body.append(p)
    const onChange = vi.fn()
    const stop = startTracking(onChange)
    await settle()
    raf.run()
    onChange.mockClear()
    ;(p.firstChild as Text).data = 'two'
    await settle()
    raf.run()
    expect(onChange).toHaveBeenCalledWith(false)
    stop()
  })

  it('ignores mutations inside <tack-root> so its own renders never loop', async () => {
    const raf = frames()
    const host = document.createElement('tack-root')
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

describe('pointsMoved', () => {
  it('counts a move of half a pixel or more, and a pin appearing or going', () => {
    const a = [{ id: 'a', x: 10, y: 10 }]
    expect(pointsMoved(a, [{ id: 'a', x: 10.4, y: 9.6 }])).toBe(false)
    expect(pointsMoved(a, [{ id: 'a', x: 10.5, y: 10 }])).toBe(true)
    expect(pointsMoved(a, [{ id: 'a', x: 10, y: 9.5 }])).toBe(true)
    expect(pointsMoved(a, [])).toBe(true)
    expect(pointsMoved(a, [{ id: 'b', x: 10, y: 10 }])).toBe(true)
  })
})

describe('createAnchorCache', () => {
  function setupCache() {
    const els = new Map<string, Element>()
    for (const id of ['a', 'b']) {
      const el = document.createElement('div')
      el.id = id
      document.body.append(el)
      box(el, 10, 10, 100, 40)
      els.set(id, el)
    }
    const resolve = vi.fn((anchor: Anchor) => document.getElementById(anchor.selector.slice(1)))
    const threads = [
      { id: 't-a', anchor: { ...anchor(50, 50), selector: '#a' } },
      { id: 't-b', anchor: { ...anchor(50, 50), selector: '#b' } },
      { id: 't-missing', anchor: { ...anchor(50, 50), selector: '#nope' } },
    ]
    return { els, resolve, threads, cache: createAnchorCache(resolve) }
  }

  it('resolves each thread once, then only re-measures connected elements', () => {
    const { resolve, threads, cache, els } = setupCache()
    expect(cache.points(threads, false).map((p) => p.id)).toEqual(['t-a', 't-b'])
    expect(resolve).toHaveBeenCalledTimes(3)
    resolve.mockClear()
    box(els.get('a') as Element, 50, 60, 100, 40)
    for (let i = 0; i < 10; i++) cache.points(threads, false)
    expect(resolve).not.toHaveBeenCalled()
    expect(cache.points(threads, false)[0]).toEqual({ id: 't-a', x: 100, y: 80 })
  })

  it('resolves a disconnected element again on the next frame', () => {
    const { resolve, threads, cache, els } = setupCache()
    cache.points(threads, false)
    resolve.mockClear()
    const old = els.get('a') as Element
    old.remove()
    const replacement = document.createElement('div')
    replacement.id = 'a'
    document.body.append(replacement)
    box(replacement, 300, 300, 100, 40)
    expect(cache.points(threads, false)[0]).toEqual({ id: 't-a', x: 350, y: 320 })
    expect(resolve).toHaveBeenCalledTimes(1)
  })

  it('retries unresolved anchors and re-resolves everything only on a full pass', () => {
    const { resolve, threads, cache } = setupCache()
    cache.points(threads, false)
    resolve.mockClear()
    const late = document.createElement('div')
    late.id = 'nope'
    document.body.append(late)
    box(late, 0, 0, 10, 10)
    expect(cache.points(threads, false).map((p) => p.id)).toEqual(['t-a', 't-b'])
    expect(resolve).not.toHaveBeenCalled()
    expect(cache.points(threads, true).map((p) => p.id)).toEqual(['t-a', 't-b', 't-missing'])
    expect(resolve).toHaveBeenCalledTimes(3)
  })

  it('corrects a connected but stale element on the next full pass', () => {
    const { resolve, threads, cache, els } = setupCache()
    cache.points(threads, false)
    const old = els.get('a') as Element
    old.id = 'renamed'
    const fresh = document.createElement('div')
    fresh.id = 'a'
    document.body.append(fresh)
    box(fresh, 500, 500, 100, 40)
    resolve.mockClear()
    expect(cache.points(threads, false)[0]).toEqual({ id: 't-a', x: 60, y: 30 })
    expect(resolve).not.toHaveBeenCalled()
    expect(cache.points(threads, true)[0]).toEqual({ id: 't-a', x: 550, y: 520 })
  })

  it('reports each thread as pinned, hidden or missing from the last pass', () => {
    const { threads, cache, els } = setupCache()
    ;(els.get('b') as HTMLElement).style.visibility = 'hidden'
    cache.points(threads, false)
    expect(cache.status('t-a')).toBe('pinned')
    expect(cache.status('t-b')).toBe('hidden')
    expect(cache.status('t-missing')).toBe('missing')
    expect(cache.status('never-tracked')).toBe('missing')
    ;(els.get('a') as Element).remove()
    expect(cache.status('t-a')).toBe('missing')
  })

  it('reports an element clipped by a scrolling ancestor as clipped, not hidden', () => {
    const scroller = document.createElement('div')
    scroller.style.overflow = 'auto'
    const el = document.createElement('p')
    el.id = 'inner'
    scroller.append(el)
    document.body.append(scroller)
    box(scroller, 0, 0, 300, 200)
    box(el, 20, 250, 100, 40)
    const cache = createAnchorCache(() => el)
    const threads = [{ id: 't', anchor: { ...anchor(50, 50), selector: '#inner' } }]
    expect(cache.points(threads, false)).toEqual([])
    expect(cache.status('t')).toBe('clipped')
    box(el, 20, 50, 100, 40)
    cache.points(threads, false)
    expect(cache.status('t')).toBe('pinned')
  })

  it('looks again when a thread was moved to another element', () => {
    const { threads, cache } = setupCache()
    const before = cache.points(threads, false).map((p) => p.id)
    expect(before).toContain('t-a')
    const moved = [{ id: 't-a', anchor: { ...anchor(0, 0), selector: '#b' } }]
    cache.points(moved, false)
    expect(cache.element('t-a')?.id).toBe('b')
  })

  it('prunes threads that left the list', () => {
    const { resolve, threads, cache } = setupCache()
    cache.points(threads, false)
    cache.points([threads[1]], false)
    resolve.mockClear()
    cache.points(threads, false)
    expect(resolve.mock.calls.map(([a]) => a.selector)).toEqual(['#a', '#nope'])
  })

  describe('with a saved spot', () => {
    const lost = (selector: string) => [
      { id: 't', anchor: { ...anchor(50, 50), selector, spot: { x: 0, y: 500 } } },
    ]

    it('waits before it shows a pin without its element, then shows it faded', () => {
      vi.useFakeTimers()
      const cache = createAnchorCache(() => null)
      expect(cache.points(lost('#nope'), false)).toEqual([])
      expect(cache.status('t')).toBe('missing')
      expect(cache.waitMs()).toBe(SPOT_GRACE_MS)
      vi.advanceTimersByTime(SPOT_GRACE_MS)
      expect(cache.points(lost('#nope'), true)).toMatchObject([{ id: 't', faded: true }])
      expect(cache.status('t')).toBe('spot')
      expect(cache.waitMs()).toBeNull()
    })

    it('looks for the element once more before it fades the pin', () => {
      vi.useFakeTimers()
      const el = document.createElement('div')
      document.body.append(el)
      box(el, 10, 10, 100, 40)
      let found: Element | null = null
      const cache = createAnchorCache(() => found)
      cache.points(lost('#late'), false)
      found = el
      vi.advanceTimersByTime(SPOT_GRACE_MS)
      expect(cache.points(lost('#late'), false)).toEqual([{ id: 't', x: 60, y: 30 }])
    })

    it('goes back to the element as soon as it is there, and waits again next time', () => {
      vi.useFakeTimers()
      const el = document.createElement('div')
      document.body.append(el)
      box(el, 10, 10, 100, 40)
      let found: Element | null = null
      const cache = createAnchorCache(() => found)
      cache.points(lost('#late'), false)
      vi.advanceTimersByTime(SPOT_GRACE_MS)
      found = el
      expect(cache.points(lost('#late'), true)).toEqual([{ id: 't', x: 60, y: 30 }])
      expect(cache.status('t')).toBe('pinned')
      found = null
      expect(cache.points(lost('#late'), true)).toEqual([])
    })

    it('shows a pin that was dropped on the empty page at once, not faded', () => {
      const cache = createAnchorCache(() => null)
      const [point] = cache.points(lost(''), false)
      expect(point).toMatchObject({ id: 't' })
      expect(point.faded).toBeUndefined()
      expect(cache.status('t')).toBe('spot')
    })

    it('keeps a pin in a closed dialog hidden', () => {
      vi.useFakeTimers()
      document.body.innerHTML = '<dialog><p id="in">Hi</p></dialog>'
      const el = document.getElementById('in') as Element
      box(el, 0, 0, 0, 0)
      const cache = createAnchorCache(() => el)
      cache.points(lost('#in'), false)
      vi.advanceTimersByTime(SPOT_GRACE_MS * 2)
      expect(cache.points(lost('#in'), true)).toEqual([])
      expect(cache.status('t')).toBe('missing')
    })
  })
})
