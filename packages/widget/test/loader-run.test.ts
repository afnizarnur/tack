import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

declare global {
  interface Window {
    happyDOM: { setURL(url: string): void }
  }
}

const KEY = 'tack:review:pk_abc'
let replaceState: ReturnType<typeof vi.spyOn>
let setItem: ReturnType<typeof vi.spyOn>
let getItem: ReturnType<typeof vi.spyOn>

function stubScript() {
  const s = document.createElement('script')
  s.src = 'https://tack.example.workers.dev/loader.js'
  s.dataset.tackKey = 'pk_abc'
  Object.defineProperty(document, 'currentScript', { value: s, configurable: true })
  return s
}

async function runLoader() {
  vi.resetModules()
  await import('../src/loader')
}

function appended() {
  return [...document.head.querySelectorAll<HTMLScriptElement>('script')]
}

beforeEach(() => {
  localStorage.clear()
  document.head.innerHTML = ''
  window.happyDOM.setURL('https://p.dev/a?tab=2')
  stubScript()
  replaceState = vi.spyOn(history, 'replaceState')
  setItem = vi.spyOn(Storage.prototype, 'setItem')
  getItem = vi.spyOn(Storage.prototype, 'getItem')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('loader run', () => {
  test('does nothing without a code', async () => {
    await runLoader()
    expect(appended()).toHaveLength(0)
    expect(replaceState).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
  })

  test('a url code is stored, cleaned from the url and passed on', async () => {
    window.happyDOM.setURL('https://p.dev/a?review=abc&tab=2#x')
    await runLoader()
    expect(localStorage.getItem(KEY)).toBe('abc')
    expect(replaceState).toHaveBeenCalledWith(null, '', 'https://p.dev/a?tab=2#x')
    expect(location.href).toBe('https://p.dev/a?tab=2#x')
    const scripts = appended()
    expect(scripts).toHaveLength(1)
    expect(scripts[0].src.endsWith('/widget.js')).toBe(true)
    expect(scripts[0].dataset.tackKey).toBe('pk_abc')
    expect(scripts[0].dataset.tackReview).toBe('abc')
  })

  test('the widget is read as UTF-8, also on a page that does not name its encoding', async () => {
    window.happyDOM.setURL('https://p.dev/a?review=abc')
    await runLoader()
    expect(appended()[0].charset).toBe('utf-8')
  })

  test('a comment link is cleaned from the url and passed on', async () => {
    window.happyDOM.setURL('https://p.dev/a?review=abc&tack=t1&tab=2#x')
    await runLoader()
    expect(location.href).toBe('https://p.dev/a?tab=2#x')
    expect(appended()[0].dataset.tackThread).toBe('t1')
  })

  test('a comment link works with a code from an earlier visit', async () => {
    localStorage.setItem(KEY, 'old')
    window.happyDOM.setURL('https://p.dev/a?tack=t1')
    await runLoader()
    expect(location.href).toBe('https://p.dev/a')
    expect(appended()[0].dataset.tackReview).toBe('old')
    expect(appended()[0].dataset.tackThread).toBe('t1')
  })

  test('a comment link with no code is left alone', async () => {
    window.happyDOM.setURL('https://p.dev/a?tack=t1')
    await runLoader()
    expect(appended()).toHaveLength(0)
    expect(location.href).toBe('https://p.dev/a?tack=t1')
  })

  test('a stored code loads the widget without touching the url', async () => {
    localStorage.setItem(KEY, 'old')
    setItem.mockClear()
    await runLoader()
    expect(appended()).toHaveLength(1)
    expect(appended()[0].dataset.tackReview).toBe('old')
    expect(replaceState).not.toHaveBeenCalled()
  })

  test('blocked storage never throws and the widget still loads', async () => {
    getItem.mockImplementation(() => {
      throw new Error('blocked')
    })
    setItem.mockImplementation(() => {
      throw new Error('blocked')
    })
    window.happyDOM.setURL('https://p.dev/a?review=abc')
    await expect(runLoader()).resolves.toBeUndefined()
    expect(appended()).toHaveLength(1)
    expect(appended()[0].dataset.tackReview).toBe('abc')
  })

  test('a throwing replaceState never throws and the widget still loads', async () => {
    replaceState.mockImplementation(() => {
      throw new Error('SecurityError')
    })
    window.happyDOM.setURL('https://p.dev/a?review=abc')
    await expect(runLoader()).resolves.toBeUndefined()
    expect(appended()).toHaveLength(1)
  })

  test('running twice appends one script', async () => {
    window.happyDOM.setURL('https://p.dev/a?review=abc')
    await runLoader()
    await runLoader()
    expect(appended()).toHaveLength(1)
  })
})
