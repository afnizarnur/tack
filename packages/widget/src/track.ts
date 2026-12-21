import type { Anchor } from '@stet/shared'
import { isInsideStetRoot } from './anchor/selector'

export type PinPoint = { x: number; y: number; visible: boolean }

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
    if (clippedBy(node, x, y)) return hidden
  }
  return { x, y, visible: true }
}

export type Cluster = { ids: string[]; x: number; y: number }

export function clusterPins(
  points: { id: string; x: number; y: number }[],
  radius = 14,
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

export function startTracking(onChange: (structural: boolean) => void): () => void {
  let frame = 0
  let structural = false
  let connected = false

  const flush = () => {
    frame = 0
    const changed = structural
    structural = false
    onChange(changed)
  }
  const schedule = (changed: boolean) => {
    structural ||= changed
    if (!frame) frame = requestAnimationFrame(flush)
  }
  const onLayout = () => schedule(false)
  const resizes = typeof ResizeObserver === 'function' ? new ResizeObserver(onLayout) : null
  const mutations = new MutationObserver((records) => {
    if (records.some(concernsPage)) schedule(true)
  })

  const connect = () => {
    if (connected) return
    connected = true
    window.addEventListener('scroll', onLayout, { capture: true, passive: true })
    window.addEventListener('resize', onLayout, { passive: true })
    resizes?.observe(document.documentElement)
    mutations.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
    })
  }
  const disconnect = () => {
    if (!connected) return
    connected = false
    window.removeEventListener('scroll', onLayout, { capture: true })
    window.removeEventListener('resize', onLayout)
    resizes?.disconnect()
    mutations.disconnect()
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      disconnect()
      return
    }
    if (connected) return
    connect()
    schedule(true)
  }

  document.addEventListener('visibilitychange', onVisibility)
  if (document.visibilityState !== 'hidden') connect()
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    disconnect()
  }
}
