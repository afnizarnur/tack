import type { Anchor } from '@stet/shared'
import { isInsideStetRoot } from './anchor/selector'
import { checkRoute, safe } from './sync'
import { CLUSTER_RADIUS } from './ui/metrics'

export type PinPoint = { x: number; y: number; visible: boolean; clipped?: true }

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

function isStet(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement
  return !!el && isInsideStetRoot(el)
}

function concernsPage(record: MutationRecord): boolean {
  if (isStet(record.target)) return false
  if (record.type !== 'childList') return true
  const nodes = [...record.addedNodes, ...record.removedNodes]
  return nodes.length === 0 || nodes.some((node) => !(node instanceof Element && isStet(node)))
}

export const FULL_PASS_MS = 500
export const FOLLOW_MS = 2000

const MOTION_STARTS = ['transitionrun', 'animationstart'] as const
const MOTION_ENDS = [
  'transitionend',
  'transitioncancel',
  'animationend',
  'animationcancel',
] as const

function fromStet(event: Event): boolean {
  return event.target instanceof Node && isStet(event.target)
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

export function startTracking(onChange: (full: boolean) => void): () => void {
  let frame = 0
  let full = false
  let connected = false
  let fullTimer: ReturnType<typeof setTimeout> | 0 = 0
  let cancelIdle: (() => void) | null = null
  let moving = 0
  let followUntil = 0

  const schedule = () => {
    if (connected && !frame) frame = requestAnimationFrame(flush)
  }
  const flush = safe(() => {
    frame = 0
    const wasFull = full
    full = false
    checkRoute()
    onChange(wasFull)
    if (moving > 0 && performance.now() < followUntil) schedule()
  })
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
    if (fromStet(event)) return
    moving++
    followUntil = performance.now() + FOLLOW_MS
    schedule()
  })
  const onMotionEnd = safe((event: Event) => {
    if (fromStet(event)) return
    moving = Math.max(0, moving - 1)
    schedule()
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
    moving = 0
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

export type Tracked = { id: string; anchor: Anchor }

export type AnchorStatus = 'pinned' | 'clipped' | 'hidden' | 'missing'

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
  const visible = new Set<string>()
  const clipped = new Set<string>()
  return {
    element(id: string): Element | null {
      const el = cache.get(id)
      return el?.isConnected ? el : null
    },
    status(id: string): AnchorStatus {
      const el = cache.get(id)
      if (!el?.isConnected) return 'missing'
      if (visible.has(id)) return 'pinned'
      if (inClosedDialog(el)) return 'missing'
      return clipped.has(id) ? 'clipped' : 'hidden'
    },
    points(threads: Tracked[], full: boolean): { id: string; x: number; y: number }[] {
      if (full) cache.clear()
      visible.clear()
      clipped.clear()
      const live = new Set<string>()
      const points: { id: string; x: number; y: number }[] = []
      for (const thread of threads) {
        live.add(thread.id)
        try {
          let el = cache.get(thread.id)
          if (el === undefined || (el !== null && !el.isConnected)) {
            el = resolve(thread.anchor)
            cache.set(thread.id, el)
          }
          if (!el) continue
          const point = pinPoint(thread.anchor, el)
          if (point.clipped) clipped.add(thread.id)
          if (!point.visible) continue
          visible.add(thread.id)
          points.push({ id: thread.id, x: point.x, y: point.y })
        } catch {}
      }
      for (const id of cache.keys()) if (!live.has(id)) cache.delete(id)
      return points
    },
  }
}
