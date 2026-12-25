import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const BASE = 'https://tack.example'
const demoCall = { headers: { 'X-Tack-Key': 'demo' } }
const pageFetch = vi.fn(async () => new Response('page'))
const realFetch = window.fetch

const added = () => document.head.querySelectorAll<HTMLScriptElement>('script[data-tack-review]')

async function run(config = '{}') {
  vi.resetModules()
  document.head.innerHTML = ''
  const block = document.createElement('script')
  block.type = 'application/json'
  block.dataset.tackDemo = ''
  block.textContent = config
  document.head.append(block)
  const script = document.createElement('script')
  script.src = `${BASE}/demo.js`
  script.dataset.tackTheme = 'paper'
  Object.defineProperty(document, 'currentScript', { value: script, configurable: true })
  await import('../src/demo/main')
}

beforeEach(() => {
  localStorage.clear()
  pageFetch.mockClear()
  window.fetch = pageFetch as unknown as typeof fetch
})

afterEach(() => {
  delete window.tackDemo
  window.fetch = realFetch
  vi.restoreAllMocks()
})

test('adds the widget next to it with the look it was given', async () => {
  await run()
  expect(added()).toHaveLength(1)
  expect(added()[0].src).toBe(`${BASE}/widget.js`)
  expect({ ...added()[0].dataset }).toEqual({
    tackTheme: 'paper',
    tackKey: 'demo',
    tackReview: 'demo',
  })
})

test("answers the demo's own requests and hands over every other one as it came", async () => {
  await run()
  const boot = await fetch(`${BASE}/v1/boot`, demoCall)
  expect(await boot.json()).toMatchObject({ me: { name: 'You' } })
  expect(pageFetch).not.toHaveBeenCalled()

  const request = new Request(`${BASE}/v1/boot`, demoCall)
  const others: Parameters<typeof fetch>[] = [
    [`${BASE}/v1/boot`],
    [`${BASE}/v1/boot`, { headers: { 'X-Tack-Key': 'pk_real' } }],
    [`${BASE}/v10/boot`, demoCall],
    ['https://other.example/v1/boot', demoCall],
    [request],
  ]
  for (const args of others) {
    await fetch(...args)
    expect(pageFetch.mock.lastCall).toEqual(args)
  }
  expect(pageFetch).toHaveBeenCalledTimes(others.length)
})

test('opens a thread by its name, and says when the widget would not', async () => {
  await run()
  const asked: string[] = []
  const host = document.createElement('tack-root')
  host.addEventListener('tack:peek', (event) => {
    const name = (event as CustomEvent<string>).detail
    asked.push(name)
    if (name === 'hello') event.preventDefault()
  })
  const waiting = window.tackDemo?.openThread('hello')
  expect(asked).toEqual([])
  document.documentElement.append(host)
  expect(await waiting).toBe(true)
  expect(await window.tackDemo?.openThread('other')).toBe(false)
  expect(asked).toEqual(['hello', 'other'])
  host.remove()
})

test('a failing request is an error answer, not a throw', async () => {
  await run()
  const res = await fetch(`${BASE}/v1/nothing/here`, demoCall)
  expect(res.status).toBe(404)
  expect(await res.json()).toEqual({ error: 'not_found' })
})

test('broken settings still start the demo', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await run('{ nope')
  expect(warn).toHaveBeenCalledOnce()
  expect(added()).toHaveLength(1)
})

test('stands aside when a real review is already running', async () => {
  vi.resetModules()
  document.head.innerHTML = '<script data-tack-review="real"></script>'
  await import('../src/demo/main')
  expect(added()).toHaveLength(1)
  expect(window.fetch).toBe(pageFetch)
})
