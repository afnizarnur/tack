import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Config } from '../config'
import { startDialogWatch } from '../dialogs'
import { isSheet } from '../layout'
import { personIndex } from '../people'
import type { FocusRequest, State } from '../state'
import { safe } from '../sync'
import { watchPointerKind } from '../touch'
import { clusterPins, startTracking } from '../track'
import { Composer } from './Composer'
import { canFocus } from './focus'
import { Launcher } from './Launcher'
import { Picker } from './Picker'
import { type Layout, Pins, threadsHere, usePinPoints } from './Pins'
import { Sidebar } from './Sidebar'
import { composing, ThreadCard } from './ThreadCard'

function useLayout(active: boolean): Layout {
  const [layout, setLayout] = useState<Layout>({ tick: 0, structure: 0 })
  useEffect(() => {
    if (!active) return
    return startTracking((full) =>
      setLayout((prev) => ({
        tick: prev.tick + 1,
        structure: prev.structure + (full ? 1 : 0),
      })),
    )
  }, [active])
  return layout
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
  const list = root.querySelector<HTMLElement>('.list')
  if (list) return rowFor(list, request.id) ?? pinFor(root, request.id) ?? list
  return pinFor(root, request.id) ?? null
}

function useEscape(ref: { current: HTMLDivElement | null }, state: State) {
  const booted = state.booted.value
  useEffect(() => {
    const root = ref.current?.getRootNode()
    if (!root) return
    const onKeyDown = safe((event: Event) => {
      if (!(event instanceof KeyboardEvent) || event.key !== 'Escape') return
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

export function App({ state, config }: { state: State; config: Config }) {
  const appRef = useFocusRequests(state)
  useHostWatchers()
  const booted = state.booted.value
  const error = state.notice.value ?? state.error.value
  const draft = state.draft.value
  const path = state.path.value
  const listOpen = state.listOpen.value
  const fadedHere =
    listOpen && state.listStatus.value === 'resolved'
      ? threadsHere(state.threads.value, path, 'resolved')
      : []
  const threads = [...threadsHere(state.threads.value, path), ...fadedHere]
  const cardOpen = (!!state.openThreadId.value && !state.docked.value) || !!state.openCluster.value
  const layout = useLayout(booted && (!!draft || cardOpen || listOpen || threads.length > 0))
  const { points, cache } = usePinPoints(booted ? threads : [], layout.structure)
  useEscape(appRef, state)
  useSheetYieldsToCard(state, cardOpen && listOpen)
  const faded = new Set(fadedHere.map((t) => t.id))
  const clusters = [
    ...clusterPins(points.filter((p) => !faded.has(p.id))),
    ...clusterPins(points.filter((p) => faded.has(p.id))),
  ]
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
  return (
    <div class="app" ref={appRef} data-me={me ? personIndex(me.id) : undefined}>
      <Pins state={state} threads={threads} clusters={clusters} />
      {draft && <Composer state={state} draft={draft} />}
      {listOpen && <Sidebar state={state} cache={cache} />}
      {cardOpen && (
        <ThreadCard state={state} clusters={clusters} cache={cache} structure={layout.structure} />
      )}
      {state.mode.value === 'comment' && <Picker state={state} />}
      {error && (
        <div class="error notice" role="status">
          {error}
        </div>
      )}
      <Launcher state={state} shortcut={config.shortcut} />
    </div>
  )
}
