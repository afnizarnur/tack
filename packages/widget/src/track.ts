import type { Anchor } from '@tack/shared'
import { isInsideTackRoot } from './anchor/selector'
import { spotPoint } from './spot'
import { checkRoute, safe } from './sync'
import { CLUSTER_RADIUS } from './ui/metrics'

type PinPoint = { x: number; y: number; visible: boolean; clipped?: true }

const EDGE = 0.5

function clippedBy(ancestor: Element, x: number, y: number): boolean {
  const style = getComputedStyle(ancestor)
  const clipsX = (style.overflowX || style.overflow || 'visible') !== 'visible'
  const clipsY = (style.overflowY || style.overflow || 'visible') !== 'visible'
  if (!clipsX && !clipsY) return false
  const rect = ancestor.getBoundingClientRect()
  if (clipsX && (x < rect.left - EDGE || x > rect.left + rect.width + EDGE)) return true
  return clipsY && (y < rect.top - EDGE || y > rect.top + rect.height + EDGE)
}

export function pinPoint(anchor: Anchor, el: Element): PinPoint {
  const rect = el.getBoundingClientRect()
  const x = rect.left + (rect.width * anchor.offsetX) / 100
  const y = rect.top + (rect.height * anchor.offsetY) / 100
  const hidden = { x, y, visible: false }
  if (!el.isConnected || (rect.width === 0 && rect.height === 0)) return hidden
  if (el.getClientRects().length === 0) return hidden
  const visibility = getComputedStyle(el).visibility
  if (visibility === 'hidden' || visibility === 'collapse') return hidden
  const doc = el.ownerDocument
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (node === doc.body || node === doc.documentElement) break
    if (clippedBy(node, x, y)) return { ...hidden, clipped: true }
  }
  return { x, y, visible: true }
}

export type Cluster = { ids: string[]; x: number; y: number }

export function clusterPins(
  points: { id: string; x: number; y: number }[],
  radius = CLUSTER_RADIUS,
): Cluster[] {
  const parent = points.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[i].x - points[j].x
      const dy = points[i].y - points[j].y
      if (dx * dx + dy * dy > radius * radius) continue
      const [a, b] = [find(i), find(j)]
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b)
    }
  }
  const groups = new Map<number, number[]>()
  for (let i = 0; i < points.length; i++) {
    const root = find(i)
    const group = groups.get(root)
    if (group) group.push(i)
    else groups.set(root, [i])
  }
  return Array.from(groups.values(), (members) => ({
    ids: members.map((i) => points[i].id),
    x: members.reduce((sum, i) => sum + points[i].x, 0) / members.length,
    y: members.reduce((sum, i) => sum + points[i].y, 0) / members.length,
  }))
}

function isTack(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement
  return !!el && isInsideTackRoot(el)
}

function concernsPage(record: MutationRecord): boolean {
  if (isTack(record.target)) return false
  if (record.type !== 'childList') return true
  const nodes = [...record.addedNodes, ...record.removedNodes]
  return nodes.length === 0 || nodes.some((node) => !(node instanceof Element && isTack(node)))
}

export const FULL_PASS_MS = 500
export const FOLLOW_MS = 2000
export const FOLLOW_BUDGET_MS = 10_000
export const FOLLOW_WINDOW_MS = 60_000
const STILL_FRAMES = 2
const FOLLOW_GAP_MS = 100
const MOVE_PX = 0.5

export type Follower = { pinned(): boolean; moved(): boolean }

type Point = { id: string; x: number; y: number }

export function pointsMoved(before: Point[], after: Point[]): boolean {
  if (before.length !== after.length) return true
  const old = new Map(before.map((p) => [p.id, p]))
  return after.some((p) => {
    const was = old.get(p.id)
    return !was || Math.abs(was.x - p.x) >= MOVE_PX || Math.abs(was.y - p.y) >= MOVE_PX
  })
}

type Span = { start: number; end: number }

function followedWithin(spans: Span[], now: number): number {
  const from = now - FOLLOW_WINDOW_MS
  while (spans.length > 0 && spans[0].end < from) spans.shift()
  return spans.reduce((sum, span) => sum + Math.max(0, span.end - Math.max(span.start, from)), 0)
}

const MOTION_STARTS = ['transitionrun', 'transitionstart', 'animationstart'] as const
const MOTION_ENDS = [
  'transitionend',
  'transitioncancel',
  'animationend',
  'animationcancel',
] as const

function fromTack(event: Event): boolean {
  return event.target instanceof Node && isTack(event.target)
}

type Idle = (cb: () => void, options: { timeout: number }) => number

function whenIdle(cb: () => void): () => void {
  const idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback
  if (typeof idle === 'function') {
    const id = idle(safe(cb), { timeout: 200 })
    return () =>
      (window as unknown as { cancelIdleCallback(id: number): void }).cancelIdleCallback(id)
  }
  const id = setTimeout(safe(cb), 0)
  return () => clearTimeout(id)
}

export function startTracking(onChange: (full: boolean) => void, follower?: Follower): () => void {
  let frame = 0
  let full = false
  let connected = false
  let fullTimer: ReturnType<typeof setTimeout> | 0 = 0
  let cancelIdle: (() => void) | null = null
  let followFrame = 0
  let followUntil = 0
  let still = 0
  const spans: Span[] = []

  const schedule = () => {
    if (connected && !frame) frame = requestAnimationFrame(flush)
  }
  const flush = safe(() => {
    frame = 0
    const wasFull = full
    full = false
    checkRoute()
    onChange(wasFull)
  })
  const followStep = safe(() => {
    followFrame = 0
    if (!follower) return
    const now = performance.now()
    spans[spans.length - 1].end = now
    still = follower.moved() ? 0 : still + 1
    const spent = followedWithin(spans, now) >= FOLLOW_BUDGET_MS
    if (still >= STILL_FRAMES || now >= followUntil || spent) return
    followFrame = requestAnimationFrame(followStep)
  })
  const follow = (until: number) => {
    if (!connected || !follower?.pinned()) return
    followUntil = followFrame ? Math.max(followUntil, until) : until
    still = 0
    if (followFrame) return
    const now = performance.now()
    if (followedWithin(spans, now) >= FOLLOW_BUDGET_MS) return
    const last = spans[spans.length - 1]
    if (last && now - last.end < FOLLOW_GAP_MS) last.end = now
    else spans.push({ start: now, end: now })
    followFrame = requestAnimationFrame(followStep)
  }
  const runFullPass = () => {
    cancelIdle = null
    full = true
    schedule()
  }
  const scheduleFullPass = () => {
    if (fullTimer || cancelIdle) return
    fullTimer = setTimeout(
      safe(() => {
        fullTimer = 0
        if (connected) cancelIdle = whenIdle(runFullPass)
      }),
      FULL_PASS_MS,
    )
  }
  const onLayout = safe(() => schedule())
  const onMotionStart = safe((event: Event) => {
    if (!fromTack(event)) follow(performance.now() + FOLLOW_MS)
  })
  const onMotionEnd = safe((event: Event) => {
    if (!fromTack(event)) follow(performance.now())
  })
  const resizes = typeof ResizeObserver === 'function' ? new ResizeObserver(onLayout) : null
  const mutations = new MutationObserver(
    safe((records: MutationRecord[]) => {
      if (!connected || !records.some(concernsPage)) return
      schedule()
      scheduleFullPass()
    }),
  )

  const connect = () => {
    if (connected) return
    connected = true
    window.addEventListener('scroll', onLayout, { capture: true, passive: true })
    window.addEventListener('resize', onLayout, { passive: true })
    for (const type of MOTION_STARTS) document.addEventListener(type, onMotionStart, true)
    for (const type of MOTION_ENDS) document.addEventListener(type, onMotionEnd, true)
    resizes?.observe(document.documentElement)
    mutations.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })
  }
  const disconnect = () => {
    if (!connected) return
    connected = false
    window.removeEventListener('scroll', onLayout, { capture: true })
    window.removeEventListener('resize', onLayout)
    for (const type of MOTION_STARTS) document.removeEventListener(type, onMotionStart, true)
    for (const type of MOTION_ENDS) document.removeEventListener(type, onMotionEnd, true)
    if (followFrame) cancelAnimationFrame(followFrame)
    followFrame = 0
    resizes?.disconnect()
    mutations.disconnect()
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    if (fullTimer) clearTimeout(fullTimer)
    fullTimer = 0
    cancelIdle?.()
    cancelIdle = null
  }
  const onVisibility = safe(() => {
    if (document.visibilityState === 'hidden') {
      disconnect()
      return
    }
    if (connected) return
    connect()
    runFullPass()
  })

  document.addEventListener('visibilitychange', onVisibility)
  if (document.visibilityState !== 'hidden') connect()
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    disconnect()
  }
}

type Tracked = { id: string; anchor: Anchor }

export type PagePoint = { id: string; x: number; y: number; faded?: true }

export const SPOT_GRACE_MS = 1000

export type AnchorStatus = 'pinned' | 'spot' | 'clipped' | 'hidden' | 'missing'

const CLOSED_DIALOG = 'dialog:not([open]), [role="dialog"][hidden], [role="alertdialog"][hidden]'

export function inClosedDialog(el: Element): boolean {
  try {
    return !!el.closest(CLOSED_DIALOG)
  } catch {
    return false
  }
}

export function createAnchorCache(resolve: (anchor: Anchor) => Element | null) {
  const cache = new Map<string, Element | null>()
  const targets = new Map<string, string>()
  const visible = new Set<string>()
  const clipped = new Map<string, PagePoint>()
  const spotted = new Set<string>()
  const missingSince = new Map<string, number>()
  const givenUp = new Set<string>()

  function graceOver(id: string): boolean {
    const since = missingSince.get(id)
    return since !== undefined && Date.now() - since >= SPOT_GRACE_MS
  }

  function lostPoint({ id, anchor }: Tracked): PagePoint | null {
    if (!anchor.spot) return null
    if (anchor.selector === '') return { id, ...spotPoint(anchor.spot) }
    const since = missingSince.get(id) ?? Date.now()
    missingSince.set(id, since)
    if (!graceOver(id)) return null
    return { id, ...spotPoint(anchor.spot), faded: true }
  }

  return {
    clippedPoints(): PagePoint[] {
      return [...clipped.values()]
    },
    waitMs(): number | null {
      const waits = [...missingSince.values()]
        .map((since) => since + SPOT_GRACE_MS - Date.now())
        .filter((ms) => ms > 0)
      return waits.length > 0 ? Math.min(...waits) : null
    },
    element(id: string): Element | null {
      const el = cache.get(id)
      return el?.isConnected ? el : null
    },
    status(id: string): AnchorStatus {
      const el = cache.get(id)
      if (spotted.has(id)) return 'spot'
      if (!el?.isConnected) return 'missing'
      if (visible.has(id)) return 'pinned'
      if (inClosedDialog(el)) return 'missing'
      return clipped.has(id) ? 'clipped' : 'hidden'
    },
    points(threads: Tracked[], full: boolean): PagePoint[] {
      if (full) cache.clear()
      visible.clear()
      clipped.clear()
      spotted.clear()
      const live = new Set<string>()
      const points: PagePoint[] = []
      for (const thread of threads) {
        live.add(thread.id)
        const { selector, index, text, stableId } = thread.anchor
        const target = JSON.stringify([selector, index, text, stableId])
        if (targets.get(thread.id) !== target) {
          targets.set(thread.id, target)
          cache.delete(thread.id)
          missingSince.delete(thread.id)
          givenUp.delete(thread.id)
        }
        try {
          let el = cache.get(thread.id)
          const lastLook = el === null && graceOver(thread.id) && !givenUp.has(thread.id)
          if (lastLook) givenUp.add(thread.id)
          if (el === undefined || lastLook || (el !== null && !el.isConnected)) {
            el = resolve(thread.anchor)
            cache.set(thread.id, el)
          }
          if (!el) {
            const lost = lostPoint(thread)
            if (!lost) continue
            spotted.add(thread.id)
            points.push(lost)
            continue
          }
          missingSince.delete(thread.id)
          givenUp.delete(thread.id)
          const point = pinPoint(thread.anchor, el)
          if (point.clipped) clipped.set(thread.id, { id: thread.id, x: point.x, y: point.y })
          if (!point.visible) continue
          visible.add(thread.id)
          points.push({ id: thread.id, x: point.x, y: point.y })
        } catch {}
      }
      for (const id of cache.keys()) if (!live.has(id)) cache.delete(id)
      for (const id of targets.keys()) {
        if (live.has(id)) continue
        targets.delete(id)
        missingSince.delete(id)
        givenUp.delete(id)
      }
      return points
    },
  }
}
