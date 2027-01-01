import type { ThreadSummary } from '@tack/shared'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Config } from '../config'
import { startDialogWatch } from '../dialogs'
import { isSheet } from '../layout'
import { MarkGuests, personIndex } from '../people'
import { needsRefresh, spotAt } from '../spot'
import type { FocusRequest, State } from '../state'
import { report, safe } from '../sync'
import { watchPointerKind } from '../touch'
import { clusterPins, type Follower, type PagePoint, pointsMoved, startTracking } from '../track'
import { Composer } from './Composer'
import { usePinDrag } from './drag'
import { canFocus } from './focus'
import { Launcher } from './Launcher'
import { Picker, targetAt } from './Picker'
import { type AnchorCache, type Layout, Pins, threadsHere, usePinPoints } from './Pins'
import { revealPin } from './reveal'
import { rowAction, Sidebar } from './Sidebar'
import { composing, ThreadCard } from './ThreadCard'

const REFRESH_AFTER_MS = 2000
const MAX_REFRESHES = 10
const LINK_WAIT_MS = 3000

type Shown = {
  threads: ThreadSummary[]
  points: PagePoint[]
  cache: AnchorCache | null
}

function useLayout(active: boolean, shown: { current: Shown }): [Layout, () => void] {
  const [layout, setLayout] = useState<Layout>({ tick: 0, structure: 0 })
  useEffect(() => {
    if (!active) return
    const follower: Follower = {
      pinned: () => shown.current.threads.length > 0,
      moved() {
        const { threads, points, cache } = shown.current
        if (!cache || !pointsMoved(points, cache.points(threads, false))) return false
        setLayout((prev) => ({ ...prev, tick: prev.tick + 1 }))
        return true
      },
    }
    return startTracking(
      (full) =>
        setLayout((prev) => ({
          tick: prev.tick + 1,
          structure: prev.structure + (full ? 1 : 0),
        })),
      follower,
    )
  }, [active, shown])
  const redraw = useRef(() => setLayout((prev) => ({ ...prev, tick: prev.tick + 1 }))).current
  return [layout, redraw]
}

function useSpotGrace(cache: AnchorCache, redraw: () => void) {
  const wait = cache.waitMs()
  useEffect(() => {
    if (wait === null) return
    const timer = setTimeout(safe(redraw), wait)
    return () => clearTimeout(timer)
  })
}

function useSpotRefresh(state: State, booted: boolean, page: string, shown: { current: Shown }) {
  const tried = useRef(new Set<string>()).current
  useEffect(() => {
    if (!booted) return
    const timer = setTimeout(
      safe(() => {
        const { threads, points, cache } = shown.current
        for (const thread of threads) {
          const point = points.find((p) => p.id === thread.id)
          if (!point || tried.has(thread.id) || tried.size >= MAX_REFRESHES) continue
          if (cache?.status(thread.id) !== 'pinned') continue
          const spot = spotAt(point.x, point.y)
          if (!needsRefresh(thread, spot, innerWidth)) continue
          tried.add(thread.id)
          state.refreshSpot(thread.id, spot).catch(report)
        }
      }),
      REFRESH_AFTER_MS,
    )
    return () => clearTimeout(timer)
  }, [booted, page])
}

function pinFor(root: HTMLElement, id: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>('.pin[data-ids]')).find((el) =>
    el.dataset.ids?.split(' ').includes(id),
  )
}

function rowFor(list: HTMLElement, id: string): HTMLElement | undefined {
  return Array.from(list.querySelectorAll<HTMLElement>('.list-row[data-thread]')).find(
    (el) => el.dataset.thread === id && el.localName !== 'div',
  )
}

function focusTarget(root: HTMLElement, request: NonNullable<FocusRequest>): HTMLElement | null {
  if (request.kind === 'comments') {
    return root.querySelector<HTMLElement>('[data-launcher="comments"]')
  }
  if (request.kind !== 'pin') return null
  const list = root.querySelector<HTMLElement>('.list:not(.leaving)')
  if (list) return rowFor(list, request.id) ?? pinFor(root, request.id) ?? list
  return pinFor(root, request.id) ?? null
}

function useEscape(ref: { current: HTMLDivElement | null }, state: State) {
  const booted = state.booted.value
  useEffect(() => {
    const root = ref.current?.getRootNode()
    if (!root) return
    const onKeyDown = safe((e: Event) => {
      const event = e as KeyboardEvent
      if (event.key !== 'Escape') return
      if (event.defaultPrevented || composing(event)) return
      if (state.escape()) event.preventDefault()
    })
    root.addEventListener('keydown', onKeyDown)
    return () => root.removeEventListener('keydown', onKeyDown)
  }, [booted, state])
}

function useSheetYieldsToCard(state: State, both: boolean) {
  useEffect(() => {
    if (both && isSheet(innerWidth)) state.closeList(false)
  })
}

function focusToolbar(root: HTMLElement, listOpen: boolean) {
  const button = root.querySelector<HTMLElement>(
    listOpen ? '[data-launcher="comments"]' : '[data-launcher="comment"]',
  )
  if (button && canFocus(button)) button.focus({ preventScroll: true })
}

function useFocusRequests(state: State) {
  const ref = useRef<HTMLDivElement>(null)
  const request = state.focusRequest.value
  useLayoutEffect(() => {
    if (!request) return
    state.focusRequest.value = null
    const root = ref.current
    if (!root) return
    if (request.kind === 'toolbar') {
      focusToolbar(root, state.listOpen.value)
      return
    }
    const target = focusTarget(root, request)
    const fallback = root.querySelector<HTMLElement>('[data-launcher="comment"]')
    ;(target ?? fallback)?.focus({ preventScroll: true })
  })
  return ref
}

function useHostWatchers() {
  useEffect(() => {
    const stopDialogs = startDialogWatch()
    const stopPointer = watchPointerKind()
    return () => {
      stopDialogs()
      stopPointer()
    }
  }, [])
}

function useLinkedThread(state: State, cache: AnchorCache) {
  const id = state.linked.value
  const arrive = (thread: ThreadSummary, late: boolean) => {
    const status = cache.status(thread.id)
    const ready = status === 'pinned' || thread.anchor.selector === '' || late
    if (!ready) return
    state.linked.value = null
    const onPage = status === 'pinned' || status === 'spot'
    if (onPage) revealPin(cache, thread)
    else state.listOpen.value = true
    const place = rowAction(status, {
      resolved: thread.status === 'resolved',
      sheet: isSheet(innerWidth),
    })
    state.openFromList(thread.id, onPage ? place : status === 'hidden' ? 'hidden' : 'missing')
  }
  const find = () => state.threads.value.find((t) => t.id === id)
  const attempt = useRef(arrive)
  attempt.current = arrive
  const revealed = useRef<string | null>(null)
  if (!id) revealed.current = null

  useEffect(() => {
    const thread = find()
    if (!thread) return
    if (state.openThreadId.value || state.mode.value === 'comment') {
      state.linked.value = null
      return
    }
    if (thread.status === 'resolved' && state.listStatus.value !== 'resolved') {
      state.listOpen.value = true
      state.setListStatus('resolved')
      return
    }
    if (cache.status(thread.id) === 'clipped' && revealed.current !== id) {
      revealed.current = id
      revealPin(cache, thread)
    }
    attempt.current(thread, false)
  })

  useEffect(() => {
    if (!id) return
    const timer = setTimeout(
      safe(() => {
        const thread = find()
        if (thread && state.linked.value === id) attempt.current(thread, true)
      }),
      LINK_WAIT_MS,
    )
    return () => clearTimeout(timer)
  }, [id])
}

function pinLook(point: PagePoint, resolvedIds: Set<string>): string {
  return `${resolvedIds.has(point.id)} ${!!point.faded}`
}

export function App({ state, config }: { state: State; config: Config }) {
  const appRef = useFocusRequests(state)
  useHostWatchers()
  const booted = state.booted.value
  const error = state.notice.value ?? state.error.value
  const draft = state.draft.value
  const path = state.path.value
  const stateKey = state.stateKey.value
  const listOpen = state.listOpen.value
  const fadedHere =
    listOpen && state.listStatus.value === 'resolved'
      ? threadsHere(state.threads.value, path, stateKey, 'resolved')
      : []
  const threads = [...threadsHere(state.threads.value, path, stateKey), ...fadedHere]
  const cardOpen = !state.docked.value && (!!state.openThreadId.value || !!state.openCluster.value)
  const shown = useRef<Shown>({ threads: [], points: [], cache: null })
  const [layout, redraw] = useLayout(
    booted && (!!draft || cardOpen || listOpen || threads.length > 0),
    shown,
  )
  const tracked = booted ? threads : []
  const { points, cache } = usePinPoints(tracked, layout.structure)
  shown.current = { threads: tracked, points, cache }
  useSpotGrace(cache, redraw)
  useSpotRefresh(state, booted, `${path} ${stateKey}`, shown)
  useLinkedThread(state, cache)
  useEscape(appRef, state)
  useSheetYieldsToCard(state, cardOpen && listOpen)
  const drag = usePinDrag((id, x, y) => {
    state.movePin(id, targetAt(x, y), x, y).catch(report)
  })
  useLayoutEffect(() => {
    state.dragCancel.current = drag.cancel
    drag.cancel()
  }, [path, stateKey])
  const { dragging } = drag
  const still = points.filter((p) => p.id !== dragging?.id)
  const resolvedIds = new Set(fadedHere.map((t) => t.id))
  const lostIds = new Set(still.filter((p) => p.faded).map((p) => p.id))
  const looks = [...new Set(still.map((p) => pinLook(p, resolvedIds)))]
  const clusters = looks.flatMap((look) =>
    clusterPins(still.filter((p) => pinLook(p, resolvedIds) === look)),
  )
  if (dragging) clusters.push({ ids: [dragging.id], x: dragging.x, y: dragging.y })
  if (!booted) {
    return (
      <div class="app">
        {error && (
          <div class="error" role="status">
            {error}
          </div>
        )}
      </div>
    )
  }
  const me = state.me.value
  const sheetOpen = isSheet(innerWidth) && (cardOpen || listOpen || !!draft)
  return (
    <MarkGuests.Provider value={state.signIn.value !== 'guest'}>
      <div class="app" ref={appRef} data-me={me ? personIndex(me.id) : undefined}>
        {!state.pinsHidden.value && (
          <Pins state={state} threads={threads} clusters={clusters} lostIds={lostIds} drag={drag} />
        )}
        {draft && <Composer state={state} draft={draft} tick={layout.tick} />}
        {listOpen && (
          <Sidebar
            state={state}
            cache={cache}
            places={state.threads.value.map((t) => cache.status(t.id)).join(' ')}
          />
        )}
        {cardOpen && (
          <ThreadCard
            key={state.peeks.value}
            state={state}
            clusters={clusters}
            cache={cache}
            structure={layout.structure}
            points={[...points, ...cache.clippedPoints()].filter((p) => !resolvedIds.has(p.id))}
          />
        )}
        {state.mode.value === 'comment' && <Picker state={state} />}
        {error && (
          <div class={sheetOpen ? 'error notice over-sheet' : 'error notice'} role="status">
            {error}
          </div>
        )}
        {!sheetOpen && <Launcher state={state} shortcut={config.shortcut} />}
        <div class="leaving-layer" />
      </div>
    </MarkGuests.Provider>
  )
}
