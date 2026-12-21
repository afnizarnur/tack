import { signal } from '@preact/signals'
import type { BootResponse } from './api'

export type Mode = 'idle' | 'comment'

export function createState() {
  const mode = signal<Mode>('idle')
  const listOpen = signal(false)
  return {
    mode,
    listOpen,
    error: signal<string | null>(null),
    project: signal<BootResponse['project'] | null>(null),
    me: signal<BootResponse['author']>(null),
    name: signal<string | null>(null),
    toggleMode() {
      mode.value = mode.value === 'comment' ? 'idle' : 'comment'
    },
    leaveMode() {
      mode.value = 'idle'
    },
    toggleList() {
      listOpen.value = !listOpen.value
    },
    pick(_el: Element, _clientX: number, _clientY: number) {
      mode.value = 'idle'
    },
  }
}

export type State = ReturnType<typeof createState>

export const state = createState()
