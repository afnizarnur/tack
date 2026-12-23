import type { ThreadSummary } from '@tack/shared'
import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { resolveAnchor } from '../anchor/resolve'
import { isSheet } from '../layout'
import { Avatar, personIndex } from '../people'
import type { State } from '../state'
import { stateKey } from '../state-key'
import { type Cluster, createAnchorCache } from '../track'
import { isUnread } from '../unread'
import { createArrivals } from './arrivals'
import type { PinDrag } from './drag'
import { PIN_SIZE } from './metrics'
import { leave } from './motion'
import { PinShape } from './PinShape'

export type Layout = { tick: number; structure: number }

export function threadsHere(
  threads: ThreadSummary[],
  path: string,
  key: string,
  status: ThreadSummary['status'] = 'open',
): ThreadSummary[] {
  return threads
    .filter((t) => t.status === status && t.pagePath === path && stateKey(t.pageUrl) === key)
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export function pinTransform(x: number, y: number): string {
  return `translate(${x}px, ${y - PIN_SIZE}px)`
}

export type AnchorCache = ReturnType<typeof createAnchorCache>

export function usePinPoints(threads: ThreadSummary[], structure: number) {
  const cache = useRef<AnchorCache | null>(null)
  cache.current ??= createAnchorCache((anchor) => resolveAnchor(anchor, document))
  const generation = useRef(structure)
  const full = generation.current !== structure
  generation.current = structure
  return { points: cache.current.points(threads, full), cache: cache.current }
}

type Enter = 'landed' | 'placed' | 'pop'

function Bubble({
  enter,
  onEntered,
  children,
}: {
  enter: Enter
  onEntered: () => void
  children: ComponentChildren
}) {
  // Kept from the first render: a changed animation name would play a second entrance.
  const first = useRef(enter).current
  useLayoutEffect(() => {
    if (first !== 'pop') onEntered()
  }, [])
  return <span class={`bubble ${first}`}>{children}</span>
}

function PinExit({ state, id }: { state: State; id: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(
    () => () => {
      const thread = state.threads.value.find((t) => t.id === id)
      if (state.pinsHidden.value || thread?.status === 'open') return
      const pin = ref.current?.closest<HTMLElement>('.pin') ?? null
      if (!pin || pin.classList.contains('resolved')) return
      leave(pin, pin.closest('.app')?.querySelector(':scope > .leaving-layer') ?? null, true)
    },
    [],
  )
  return <span ref={ref} hidden />
}

function pinLabel(first: ThreadSummary, count: number, unread: number, lost: boolean): string {
  const single = count === 1
  return [
    single ? `Comment by ${first.createdBy.name}` : `${count} comments`,
    unread > 0 ? (single ? 'unread' : `${unread} unread`) : null,
    lost ? 'element gone' : null,
  ]
    .filter((part) => part !== null)
    .join(', ')
}

function isActive(state: State, ids: string[]): boolean {
  const openId = state.openThreadId.value
  const cluster = state.openCluster.value
  return ids.some((id) => id === openId || !!cluster?.includes(id))
}

export function Pins({
  state,
  threads,
  clusters,
  lostIds,
  drag,
}: {
  state: State
  threads: ThreadSummary[]
  clusters: Cluster[]
  lostIds: Set<string>
  drag: PinDrag
}) {
  const byId = new Map(threads.map((t) => [t.id, t]))
  const seen = state.seenMap.value
  const myId = state.me.value?.id ?? null
  const openId = state.openThreadId.value
  const movable = state.canWrite.value
  const passive = state.mode.value === 'comment'
  const arrivals = useRef<ReturnType<typeof createArrivals> | null>(null)
  arrivals.current ??= createArrivals()
  arrivals.current.update(state.threads.value, myId, (t) => isUnread(t, seen, myId, openId))
  const lookFor = (ids: string[]) =>
    ids.map((id) => arrivals.current?.look(id)).find((look) => look) ?? null
  const settle = (ids: string[]) => {
    for (const id of ids) arrivals.current?.done(id)
  }
  return (
    <div class={passive ? 'pins passive' : 'pins'}>
      {clusters.map((cluster) => {
        const first = byId.get(cluster.ids[0])
        if (!first) return null
        const single = cluster.ids.length === 1
        const active = isActive(state, cluster.ids)
        const lost = lostIds.has(cluster.ids[0])
        const resolved = first.status === 'resolved'
        const look = lookFor(cluster.ids)
        const unread = cluster.ids.filter((id) => {
          const thread = byId.get(id)
          return !!thread && isUnread(thread, seen, myId, openId)
        }).length
        return (
          <button
            key={cluster.ids.join(' ')}
            type="button"
            class={`pin${single ? '' : ' cluster'}${single && first.createdBy.isAgent ? ' agent' : ''}${active ? ' active' : ''}${unread > 0 ? ' unread' : ''}${resolved ? ' resolved' : ''}${lost ? ' faded' : ''}${drag.dragging?.id === cluster.ids[0] ? ' dragging' : ''}`}
            data-ids={cluster.ids.join(' ')}
            data-color={
              single && !first.createdBy.isAgent ? personIndex(first.createdBy.id) : undefined
            }
            aria-expanded={active}
            aria-label={pinLabel(first, cluster.ids.length, unread, lost)}
            style={{ transform: pinTransform(cluster.x, cluster.y) }}
            {...(single && movable ? drag.bind(first.id, cluster) : {})}
            onClick={() => {
              if (resolved && state.listOpen.value && isSheet(innerWidth)) {
                if (single) state.openFromList(first.id, 'sheet')
                else state.openClusterDocked(cluster.ids)
                return
              }
              state.pinClick(cluster.ids)
            }}
          >
            <Bubble
              enter={look === 'landed' || look === 'placed' ? look : 'pop'}
              onEntered={() => settle(cluster.ids)}
            >
              <PinShape pin={state.theme.pin} />
              {single ? (
                <Avatar person={first.createdBy} size={28} muted={resolved} />
              ) : (
                <span class="avatar count" data-size="28" aria-hidden="true">
                  {cluster.ids.length}
                </span>
              )}
            </Bubble>
            {look === 'pinged' && <span class="ping" onAnimationEnd={() => settle(cluster.ids)} />}
            {single && <PinExit state={state} id={first.id} />}
          </button>
        )
      })}
    </div>
  )
}
