import { useEffect, useState } from 'preact/hooks'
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
    return startTracking((structural) =>
      setLayout((prev) => ({
        tick: prev.tick + 1,
        structure: prev.structure + (structural ? 1 : 0),
      })),
    )
  }, [active])
  return layout
}

export function App({ state, config }: { state: State; config: Config }) {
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
    <div class="app">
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
