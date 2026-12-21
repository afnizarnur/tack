import { describe, expect, test } from 'vitest'
import { readConfig, shouldLoad, takeReviewCode } from '../src/loader-lib'

describe('takeReviewCode', () => {
  test('removes review and keeps other params and hash', () => {
    expect(takeReviewCode('https://p.dev/a?review=abc&tab=2#x')).toEqual({
      code: 'abc',
      cleanHref: 'https://p.dev/a?tab=2#x',
    })
  })
  test('leaves urls without review alone', () => {
    expect(takeReviewCode('https://p.dev/a?tab=2')).toEqual({
      code: null,
      cleanHref: 'https://p.dev/a?tab=2',
    })
  })
  test('treats an empty review as no code', () => {
    expect(takeReviewCode('https://p.dev/a?review=')).toEqual({
      code: null,
      cleanHref: 'https://p.dev/a',
    })
  })
})

describe('shouldLoad', () => {
  test('url code wins, then stored, else null', () => {
    expect(shouldLoad('old', 'new')).toBe('new')
    expect(shouldLoad('old', null)).toBe('old')
    expect(shouldLoad(null, null)).toBeNull()
  })
})

describe('readConfig', () => {
  test('reads data attributes', () => {
    const s = document.createElement('script')
    s.src = 'https://stet.example.workers.dev/loader.js'
    expect(readConfig(s)).toBeNull()
    s.dataset.stetKey = 'pk_abc'
    expect(readConfig(s)).toEqual({
      apiBase: 'https://stet.example.workers.dev',
      projectKey: 'pk_abc',
      deployVersion: null,
      shortcut: true,
    })
    s.dataset.stetShortcut = 'off'
    s.dataset.stetVersion = 'v12'
    expect(readConfig(s)).toMatchObject({ deployVersion: 'v12', shortcut: false })
  })
})
