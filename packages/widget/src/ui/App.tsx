import type { Config } from '../config'
import type { State } from '../state'
import { Launcher } from './Launcher'
import { Picker } from './Picker'

export function App({ state, config }: { state: State; config: Config }) {
  const error = state.error.value
  return (
    <div class="app">
      {error ? (
        <div class="error" role="status">
          {error}
        </div>
      ) : (
        <>
          {state.mode.value === 'comment' && <Picker state={state} />}
          <Launcher state={state} shortcut={config.shortcut} />
        </>
      )}
    </div>
  )
}
