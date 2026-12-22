import { describe, expect, test } from 'vitest'
import { moveStetStorage, readConfig, shouldLoad, takeReviewCode } from '../src/loader-lib'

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
      cleanHref: 'https://p.dev/a?review=',
    })
  })
  test('keeps the rest of the url byte for byte', () => {
    expect(
      takeReviewCode('https://p.dev/a?review=abc&flag&q=a%20b&x=1~2&r=1&r=2&e=%E2%9C%93#h'),
    ).toEqual({
      code: 'abc',
      cleanHref: 'https://p.dev/a?flag&q=a%20b&x=1~2&r=1&r=2&e=%E2%9C%93#h',
    })
  })
  test('removes review from the middle', () => {
    expect(takeReviewCode('https://p.dev/a?a=1&review=x&b=2').cleanHref).toBe(
      'https://p.dev/a?a=1&b=2',
    )
  })
  test('drops the question mark when review is the only parameter', () => {
    expect(takeReviewCode('https://p.dev/a?review=x#h')).toEqual({
      code: 'x',
      cleanHref: 'https://p.dev/a#h',
    })
  })
  test('removes every review and uses the first non-empty one', () => {
    expect(takeReviewCode('https://p.dev/a?review=&a=1&review=two&review=three')).toEqual({
      code: 'two',
      cleanHref: 'https://p.dev/a?a=1',
    })
  })
  test('handles urls with no query', () => {
    expect(takeReviewCode('https://p.dev/a#h')).toEqual({
      code: null,
      cleanHref: 'https://p.dev/a#h',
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
    s.src = 'https://tack.example.workers.dev/loader.js'
    expect(readConfig(s)).toBeNull()
    s.dataset.tackKey = 'pk_abc'
    expect(readConfig(s)).toEqual({
      apiBase: 'https://tack.example.workers.dev',
      projectKey: 'pk_abc',
      deployVersion: null,
      shortcut: true,
    })
    s.dataset.tackShortcut = 'off'
    s.dataset.tackVersion = 'v12'
    expect(readConfig(s)).toMatchObject({ deployVersion: 'v12', shortcut: false })
  })
})

describe('moveStetStorage', () => {
  test('moves saved data to the new name without replacing newer values', () => {
    localStorage.clear()
    localStorage.setItem('stet:device', 'd1')
    localStorage.setItem('stet:name', 'Old')
    localStorage.setItem('tack:name', 'New')
    localStorage.setItem('other', 'x')
    moveStetStorage(localStorage)
    expect({ ...localStorage }).toEqual({ 'tack:device': 'd1', 'tack:name': 'New', other: 'x' })
    localStorage.clear()
  })
})
