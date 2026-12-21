import type { ThreadSummary } from '@stet/shared'
import { pagePath } from '@stet/shared/src/page-path'
import { useRef } from 'preact/hooks'
import { resolveAnchor } from '../anchor/resolve'
import { Avatar } from '../people'
import type { State } from '../state'
import { clusterPins, pinPoint } from '../track'

export const PIN_SIZE = 28

export type Layout = { tick: number; structure: number }

export function currentPath(): string {
  try {
    return pagePath(location.href)
  } catch {
    return ''
  }
}

export function threadsHere(threads: ThreadSummary[], path: string): ThreadSummary[] {
  return threads
    .filter((t) => t.status === 'open' && t.pagePath === path)
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export function pinTransform(x: number, y: number): string {
  return `translate(${x}px, ${y - PIN_SIZE}px)`
}

function usePinPoints(threads: ThreadSummary[], structure: number) {
  const cache = useRef(new Map<string, Element | null>())
  const generation = useRef(structure)
  if (generation.current !== structure) {
    cache.current.clear()
    generation.current = structure
  }
  const points: { id: string; x: number; y: number }[] = []
  for (const thread of threads) {
    try {
      let el = cache.current.get(thread.id)
      if (el === undefined || (el && !el.isConnected)) {
        el = resolveAnchor(thread.anchor, document)
        cache.current.set(thread.id, el)
      }
      if (!el) continue
      const point = pinPoint(thread.anchor, el)
      if (point.visible) points.push({ id: thread.id, x: point.x, y: point.y })
    } catch {}
  }
  return points
}

export function Pins({ state, layout }: { state: State; layout: Layout }) {
  const threads = threadsHere(state.threads.value, currentPath())
  const points = usePinPoints(threads, layout.structure)
  const byId = new Map(threads.map((t) => [t.id, t]))
  const clusters = clusterPins(points)
  const passive = state.mode.value === 'comment'
  return (
    <div class={passive ? 'pins passive' : 'pins'}>
      {clusters.map((cluster) => {
        const first = byId.get(cluster.ids[0])
        if (!first) return null
        const single = cluster.ids.length === 1
        return (
          <button
            key={cluster.ids.join(' ')}
            type="button"
            class={single ? 'pin' : 'pin cluster'}
            aria-label={
              single ? `Comment by ${first.createdBy.name}` : `${cluster.ids.length} comments`
            }
            style={{ transform: pinTransform(cluster.x, cluster.y) }}
            onClick={() => {
              if (state.mode.value !== 'comment') state.openThread(first.id)
            }}
          >
            {single ? (
              <Avatar person={first.createdBy} size={28} />
            ) : (
              <span class="avatar count" data-size="28" aria-hidden="true">
                {cluster.ids.length}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
