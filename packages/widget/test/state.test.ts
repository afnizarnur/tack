import { describe, expect, it } from 'vitest'
import { createState } from '../src/state'

describe('state', () => {
  it('starts idle with nothing loaded', () => {
    const state = createState()
    expect(state.mode.value).toBe('idle')
    expect(state.error.value).toBeNull()
    expect(state.project.value).toBeNull()
    expect(state.me.value).toBeNull()
    expect(state.listOpen.value).toBe(false)
  })

  it('toggles and leaves comment mode', () => {
    const state = createState()
    state.toggleMode()
    expect(state.mode.value).toBe('comment')
    state.toggleMode()
    expect(state.mode.value).toBe('idle')
    state.toggleMode()
    state.leaveMode()
    expect(state.mode.value).toBe('idle')
  })

  it('pick leaves comment mode', () => {
    const state = createState()
    state.toggleMode()
    state.pick({} as Element, 10, 20)
    expect(state.mode.value).toBe('idle')
  })

  it('toggles the list placeholder', () => {
    const state = createState()
    state.toggleList()
    expect(state.listOpen.value).toBe(true)
    state.toggleList()
    expect(state.listOpen.value).toBe(false)
  })
})
