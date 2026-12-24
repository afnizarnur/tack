import type { ThreadDetail } from '@tack/shared'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { askToPeek, installPeek } from '../src/demo/peek'
import { buildSamples } from '../src/demo/samples'
import { createState, type State, type ThreadApi, toSummary } from '../src/state'

const PAGE = 'https://tack.example/'
let state: State
let host: HTMLElement
let card: HTMLElement
let remove: () => void
let samples: ThreadDetail[]

const settle = () => new Promise((resolve) => setTimeout(resolve))

beforeEach(() => {
  document.body.innerHTML = '<h1 id="a">A</h1><p id="b">B</p><p id="c">C</p>'
  samples = buildSamples(
    {
      samples: [
        { name: 'a', on: '#a', by: 'Mira', text: 'One' },
        { name: 'b', on: '#b', by: 'Theo', text: 'Two' },
        { name: 'c', on: '#c', by: 'Theo', text: 'Done', resolved: { by: 'Theo' } },
        { on: '#c', by: 'Theo', text: 'No name' },
      ],
    },
    PAGE,
    1_000_000,
  )
  state = createState()
  const getThread = async (id: string) => samples.find((t) => t.id === id)
  state.attach({ getThread } as unknown as ThreadApi, null, 'demo')
  state.threads.value = samples.map(toSummary)
  host = document.createElement('tack-root')
  const root = host.attachShadow({ mode: 'open' })
  card = document.createElement('div')
  card.className = 'card'
  card.tabIndex = -1
  root.append(card)
  document.documentElement.append(host)
  remove = installPeek(state, host, root)
})

afterEach(() => {
  remove()
  host.remove()
  localStorage.clear()
})

test('a name becomes the id, and a sample without one keeps its number', () => {
  expect(samples.map((t) => t.id)).toEqual(['a', 'b', 'c', 'sample-4'])
})

test('opens one thread after another without asking for focus or marking them read', async () => {
  const focus = state.cardFocus.value
  expect(askToPeek(host, 'a')).toBe(true)
  await settle()
  expect(state.openDetail.value?.id).toBe('a')
  expect(askToPeek(host, 'b')).toBe(true)
  await settle()
  expect(state.openThreadId.value).toBe('b')
  expect(state.cardFocus.value).toBe(focus)
  expect(state.isPeeking()).toBe(true)
  expect(state.seenMap.value).toEqual({})
})

test('leaves threads that are resolved or unknown alone', () => {
  expect(askToPeek(host, 'c')).toBe(false)
  expect(askToPeek(host, 'nope')).toBe(false)
  expect(state.openThreadId.value).toBeNull()
})

test('closing the thread ends it for good, and focus stays on the page', () => {
  askToPeek(host, 'a')
  state.close()
  expect(state.openThreadId.value).toBeNull()
  expect(state.focusRequest.value).toBeNull()
  expect(askToPeek(host, 'b')).toBe(false)
})

test('a click on the page closes the thread but the next one may still open', () => {
  askToPeek(host, 'a')
  state.pageClicked()
  expect(state.openThreadId.value).toBeNull()
  expect(askToPeek(host, 'b')).toBe(true)
})

test('using the thread makes it the visitor’s own: read, and never swapped', async () => {
  askToPeek(host, 'a')
  await settle()
  card.dispatchEvent(new Event('focusin', { bubbles: true }))
  expect(state.isPeeking()).toBe(false)
  expect(Object.keys(state.seenMap.value)).toEqual(['a'])
  expect(askToPeek(host, 'b')).toBe(false)
  expect(state.openThreadId.value).toBe('a')
})

test('waits while the list is open', () => {
  state.toggleList()
  expect(askToPeek(host, 'a')).toBe(false)
  state.toggleList()
  expect(askToPeek(host, 'a')).toBe(true)
})

test.each([
  ['opened a thread', () => state.open('b')],
  ['started a comment', () => state.toggleMode()],
  ['hid the pins', () => state.togglePins()],
])('stays out of the way once the visitor has %s', (_what, act) => {
  askToPeek(host, 'a')
  act()
  expect(askToPeek(host, 'a')).toBe(false)
})

test('does nothing without the demo listener', () => {
  remove()
  expect(askToPeek(host, 'a')).toBe(false)
  expect(state.openThreadId.value).toBeNull()
})
