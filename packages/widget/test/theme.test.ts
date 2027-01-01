import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, readTheme, THEMES } from '../src/theme'

const warn = vi.fn()
beforeEach(() => warn.mockClear())

describe('the round panel', () => {
  it('is for Tack and Umia, which also move the same', () => {
    const host = document.createElement('div')
    const round = Object.keys(THEMES).filter((id) => {
      applyTheme(host, readTheme({ tackTheme: id }, warn))
      return host.dataset.tackPanel === 'round'
    })
    expect(round).toEqual(['tack', 'umia'])
    expect(THEMES.umia.motion).toBe(THEMES.tack.motion)
  })
})

describe('readTheme', () => {
  it('still takes clover, the old name of umia, without a warning', () => {
    expect(readTheme({ tackTheme: ' Clover ' }, warn)).toEqual(
      readTheme({ tackTheme: 'umia' }, warn),
    )
    expect(readTheme({ tackTheme: 'clover' }, warn).id).toBe('umia')
    expect(warn).not.toHaveBeenCalled()
  })

  it('uses Tack when nothing is set', () => {
    expect(readTheme({}, warn)).toEqual({
      id: 'tack',
      mode: null,
      accent: null,
      pin: 'teardrop',
      avatar: 'round',
      sidebar: 'floating',
      rows: 'plain',
      motion: 'springy',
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

  it.each(['papre', 'constructor', '__proto__'])('falls back to Tack for %j', (name) => {
    expect(readTheme({ tackTheme: name }, warn).id).toBe('tack')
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

  it('locks the mode for Tack and Ink only', () => {
    expect(readTheme({ tackMode: 'light' }, warn).mode).toBe('light')
    expect(readTheme({ tackTheme: 'ink', tackMode: 'light' }, warn).mode).toBe('light')
    expect(readTheme({ tackTheme: 'console', tackMode: 'light' }, warn).mode).toBeNull()
  })

  it('knows every theme', () => {
    expect(Object.keys(THEMES)).toHaveLength(22)
  })

  it('takes a button colour for the tack theme only', () => {
    expect(readTheme({ tackAccent: ' Blue ' }, warn).accent).toBe('#0b55e0')
    expect(readTheme({ tackTheme: 'paper', tackAccent: 'blue' }, warn).accent).toBeNull()
    expect(warn).not.toHaveBeenCalled()
  })

  it('warns about a button colour it cannot read and keeps the default', () => {
    expect(readTheme({ tackAccent: 'bleu' }, warn).accent).toBeNull()
    expect(warn.mock.calls).toEqual([['Tack: unknown accent "bleu". Using the defaults.']])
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
