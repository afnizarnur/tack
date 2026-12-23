import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, readTheme, THEMES } from '../src/theme'

const warn = vi.fn()
beforeEach(() => warn.mockClear())

describe('readTheme', () => {
  it('uses Ink when nothing is set', () => {
    expect(readTheme({}, warn)).toEqual({
      id: 'ink',
      mode: null,
      pin: 'teardrop',
      avatar: 'round',
      sidebar: 'floating',
      rows: 'plain',
      motion: 'calm',
    })
    expect(warn).not.toHaveBeenCalled()
  })

  it('forgives case and spaces', () => {
    expect(readTheme({ tackTheme: ' Paper ', tackPin: 'TAG' }, warn)).toMatchObject({
      id: 'paper',
      pin: 'tag',
    })
    expect(warn).not.toHaveBeenCalled()
  })

  it.each(['papre', 'constructor', '__proto__'])('falls back to Ink for %j', (name) => {
    expect(readTheme({ tackTheme: name }, warn).id).toBe('ink')
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('treats an empty attribute as not set', () => {
    expect(readTheme({ tackTheme: '', tackPin: ' ' }, warn)).toEqual(readTheme({}, warn))
    expect(warn).not.toHaveBeenCalled()
  })

  it('warns once, naming what was wrong', () => {
    readTheme({ tackTheme: 'papre', tackPin: 'circle' }, warn)
    expect(warn.mock.calls).toEqual([
      ['Tack: unknown theme "papre", pin "circle". Using the defaults.'],
    ])
  })

  it("keeps the theme's own choice when one is unknown", () => {
    expect(readTheme({ tackTheme: 'linen', tackRows: 'toString' }, warn).rows).toBe('cards')
  })

  it('lets the script tag change a choice', () => {
    expect(
      readTheme({ tackTheme: 'linen', tackPin: 'tag', tackSidebar: 'docked' }, warn),
    ).toMatchObject({ pin: 'tag', sidebar: 'docked', rows: 'cards' })
  })

  it('locks the mode for Ink only', () => {
    expect(readTheme({ tackMode: 'light' }, warn).mode).toBe('light')
    expect(readTheme({ tackTheme: 'console', tackMode: 'light' }, warn).mode).toBeNull()
  })

  it('knows twenty themes', () => {
    expect(Object.keys(THEMES)).toHaveLength(20)
  })
})

describe('applyTheme', () => {
  it('puts the theme and choices on the host', () => {
    const host = document.createElement('tack-root')
    applyTheme(host, readTheme({ tackTheme: 'office' }, warn))
    expect({ ...host.dataset }).toEqual({
      tackTheme: 'office',
      tackPin: 'speech',
      tackAvatar: 'round',
      tackSidebar: 'docked',
      tackRows: 'ruled',
      tackMotion: 'crisp',
    })
    applyTheme(host, readTheme({ tackMode: 'dark' }, warn))
    expect(host.dataset.tackMode).toBe('dark')
  })
})
