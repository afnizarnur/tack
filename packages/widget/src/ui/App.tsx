import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Config } from '../config'
import type { State } from '../state'
import { startTracking } from '../track'
import { Composer } from './Composer'
import { Launcher } from './Launcher'
import { Picker } from './Picker'
import { currentPath, type Layout, Pins, threadsHere } from './Pins'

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

function useFocusRequests(state: State) {
  const ref = useRef<HTMLDivElement>(null)
  const request = state.focusRequest.value
  useLayoutEffect(() => {
    if (!request) return
    state.focusRequest.value = null
    const root = ref.current
    if (!root) return
    const pin =
      request.kind === 'pin'
        ? Array.from(root.querySelectorAll<HTMLElement>('.pin[data-ids]')).find((el) =>
            el.dataset.ids?.split(' ').includes(request.id),
          )
        : undefined
    const target = pin ?? root.querySelector<HTMLElement>('[data-launcher="comment"]')
    target?.focus({ preventScroll: true })
  })
  return ref
}

export function App({ state, config }: { state: State; config: Config }) {
  const appRef = useFocusRequests(state)
  const booted = state.booted.value
  const error = state.error.value
  const draft = state.draft.value
  const hasPins = threadsHere(state.threads.value, currentPath()).length > 0
  const layout = useLayout(booted && (!!draft || hasPins))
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
  return (
    <div class="app" ref={appRef}>
      <Pins state={state} layout={layout} />
      {draft && <Composer state={state} draft={draft} />}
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
