import type { ThreadDetail, ThreadSummary } from '@tack/shared'
import { type ComponentChild, h, render } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sheetBelow } from '../src/layout'
import { stateHref } from '../src/link'
import { createState, type ThreadApi } from '../src/state'
import { markSeen, pruneSeen, seen } from '../src/storage'
import { elementTag, quoteFor } from '../src/thread'
import {
  filterThreads,
  groupThreads,
  MAX_ROWS,
  newestRows,
  pageLabel,
  rowAction,
  rowLabel,
  ThreadRow,
} from '../src/ui/Sidebar'

const ORIGIN = 'http://localhost:4173'

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
})

const ann = { id: 'a1', name: 'Ann', isAgent: false }
const ben = { id: 'b1', name: 'Ben Ode', isAgent: false }
const cat = { id: 'c1', name: 'Cat', isAgent: false }
const now = new Date(2026, 11, 21, 12).getTime()

function thread(overrides: Partial<ThreadSummary> = {}): ThreadSummary {
  return {
    id: 't1',
    pagePath: '/basic.html',
    pageUrl: 'http://localhost:4173/basic.html',
    anchor: {
      selector: 'body > main:nth-of-type(1) > h1:nth-of-type(1)',
      text: '',
      offsetX: 50,
      offsetY: 50,
    },
    element: { text: 'Too tight spacing', values: {} },
    viewport: { width: 1280, height: 800 },
    size: 'desktop',
    theme: 'light',
    deployVersion: null,
    kind: null,
    status: 'open',
    createdBy: ann,
    createdAt: now - 60_000,
    resolvedBy: null,
    resolvedAt: null,
    resolvedVersion: null,
    resolvedChanges: null,
    commentCount: 1,
    lastActivityAt: now - 60_000,
    firstComment: { author: ann, body: 'Make this calmer', createdAt: now - 60_000 },
    latestComment: { author: ann, body: 'Make this calmer', createdAt: now - 60_000 },
    ...overrides,
  }
}

const allFound = () => 'pinned' as const

describe('groupThreads', () => {
  it('puts a thread on another path under otherPages', () => {
    const groups = groupThreads([thread({ id: 'x', pagePath: '/other.html' })], {
      path: '/basic.html',
      stateKey: '',
      resolved: allFound,
    })
    expect(groups.otherPages.map((t) => t.id)).toEqual(['x'])
    expect(groups.here).toEqual([])
    expect(groups.notOnScreen).toEqual([])
  })

  it('puts a missing element under notOnScreen and a hidden one under here', () => {
    const status = { gone: 'missing', veiled: 'hidden', shown: 'pinned' } as const
    const groups = groupThreads(
      [thread({ id: 'gone' }), thread({ id: 'veiled' }), thread({ id: 'shown' })],
      { path: '/basic.html', stateKey: '', resolved: (t) => status[t.id as keyof typeof status] },
    )
    expect(groups.notOnScreen.map((t) => t.id)).toEqual(['gone'])
    expect(groups.here.map((t) => t.id).sort()).toEqual(['shown', 'veiled'])
  })

  it('puts a thread left on another state under otherStates, wherever its element is', () => {
    const threads = ['pinned', 'missing'].map((id) =>
      thread({ id, pageUrl: `${ORIGIN}/basic.html?state=b` }),
    )
    const ctx = {
      path: '/basic.html',
      resolved: (t: ThreadSummary) => t.id as 'pinned' | 'missing',
    }
    const away = groupThreads(threads, { ...ctx, stateKey: 'state=a' })
    expect(away.otherStates).toHaveLength(2)
    expect([...away.here, ...away.notOnScreen, ...away.otherPages]).toEqual([])
    const home = groupThreads(threads, { ...ctx, stateKey: 'state=b' })
    expect(home.otherStates).toEqual([])
    expect(home.here.map((t) => t.id)).toEqual(['pinned'])
  })

  it('keeps the newest activity first in every group', () => {
    const groups = groupThreads(
      [
        thread({ id: 'old', lastActivityAt: 1 }),
        thread({ id: 'new', lastActivityAt: 3 }),
        thread({ id: 'mid', lastActivityAt: 2 }),
        thread({ id: 'o1', pagePath: '/x', lastActivityAt: 1 }),
        thread({ id: 'o2', pagePath: '/x', lastActivityAt: 5 }),
      ],
      { path: '/basic.html', stateKey: '', resolved: allFound },
    )
    expect(groups.here.map((t) => t.id)).toEqual(['new', 'mid', 'old'])
    expect(groups.otherPages.map((t) => t.id)).toEqual(['o2', 'o1'])
  })
})

describe('filterThreads', () => {
  const said = (body: string, author = ann) => ({ author, body, createdAt: 1 })
  const tight = thread({
    id: 'tight',
    element: { text: 'Element words', values: {} },
    firstComment: said('Too tight spacing'),
    latestComment: said('Fixed on Monday', cat),
  })
  const loose = thread({
    id: 'loose',
    firstComment: said('Loose', ben),
    latestComment: said('Loose', ben),
    createdBy: ben,
    pagePath: '/pricing',
  })
  const done = thread({
    id: 'done',
    status: 'resolved',
    firstComment: said('tight too'),
  })
  const base = { query: '', status: 'open' as const, onlyMine: false, myId: null }
  const ids = (list: ThreadSummary[]) => list.map((t) => t.id)

  it('matches the first comment and the latest reply, not the element text', () => {
    expect(ids(filterThreads([tight, loose], { ...base, query: 'TIGHT' }))).toEqual(['tight'])
    expect(ids(filterThreads([tight, loose], { ...base, query: 'monday' }))).toEqual(['tight'])
    expect(ids(filterThreads([tight, loose], { ...base, query: 'cat' }))).toEqual(['tight'])
    expect(filterThreads([tight, loose], { ...base, query: 'element words' })).toEqual([])
  })

  it('matches the author name and the page path, ignoring outer spaces', () => {
    expect(ids(filterThreads([tight, loose], { ...base, query: '  ben ' }))).toEqual(['loose'])
    expect(ids(filterThreads([tight, loose], { ...base, query: 'pricing' }))).toEqual(['loose'])
  })

  it('matches everything with an empty or blank query', () => {
    expect(ids(filterThreads([tight, loose], { ...base, query: '   ' }))).toEqual([
      'tight',
      'loose',
    ])
  })

  it('lists open threads for Open and resolved ones for Resolved, never both', () => {
    expect(ids(filterThreads([tight, done], base))).toEqual(['tight'])
    expect(ids(filterThreads([tight, done], { ...base, status: 'resolved' }))).toEqual(['done'])
  })

  it('keeps only the viewer’s threads with onlyMine, and none before the viewer has an id', () => {
    expect(ids(filterThreads([tight, loose], { ...base, onlyMine: true, myId: 'b1' }))).toEqual([
      'loose',
    ])
    expect(filterThreads([tight, loose], { ...base, onlyMine: true, myId: null })).toEqual([])
  })
})

describe('rows', () => {
  it('caps the list at the newest 200 and says there are more', () => {
    const many = Array.from({ length: MAX_ROWS + 5 }, (_, i) =>
      thread({ id: `t${i}`, lastActivityAt: i }),
    )
    const { rows, more } = newestRows(many)
    expect(rows).toHaveLength(200)
    expect(more).toBe(true)
    expect(rows[0].id).toBe(`t${MAX_ROWS + 4}`)
    expect(rows.some((t) => t.id === 't0')).toBe(false)
    expect(newestRows(many.slice(0, 200)).more).toBe(false)
  })

  it('takes the tag from the selector’s last step', () => {
    expect(elementTag('body > main:nth-of-type(1) > button:nth-of-type(2)')).toBe('button')
    expect(elementTag('#app > my-card.big')).toBe('my-card')
    expect(elementTag('[data-testid="card-garden"]')).toBe('element')
  })

  it('quotes the element text on one line, at most 120 characters', () => {
    expect(quoteFor(thread({ element: { text: '  Two\n  lines ', values: {} } }))).toEqual({
      text: 'Two lines',
      isTag: false,
    })
    const long = quoteFor(thread({ element: { text: 'a'.repeat(130), values: {} } }))
    expect(long.text).toBe(`${'a'.repeat(120)}…`)
    expect(quoteFor(thread({ element: { text: '', values: {} } }))).toEqual({
      text: 'h1',
      isTag: true,
    })
  })

  it('builds a label that starts with the author', () => {
    const t = thread({
      createdBy: ben,
      commentCount: 3,
      size: 'phone',
      lastActivityAt: now - 5 * 60_000,
      firstComment: { author: ben, body: 'Make\nthis calmer', createdAt: 1 },
      latestComment: { author: cat, body: 'Agreed', createdAt: 2 },
    })
    expect(rowLabel(t, now, { unread: true, where: null })).toBe(
      'Ben Ode, 5m ago, Make this calmer, Cat: Agreed, 3 comments, phone, unread',
    )
    expect(
      rowLabel(thread({ pagePath: '/other.html' }), now, {
        unread: false,
        where: '/other.html',
      }),
    ).toBe('Ann, 1m ago, Make this calmer, desktop, /other.html')
  })
})

function mount(node: ComponentChild) {
  const root = document.createElement('div')
  document.body.append(root)
  render(node, root)
  return root
}

describe('ThreadRow', () => {
  it('links another page’s row to its exact saved url', () => {
    const url = 'http://localhost:4173/other.html?option=b'
    const root = mount(
      h(ThreadRow, {
        thread: thread({ pageUrl: url, pagePath: '/other.html' }),
        now,
        unread: false,
        place: 'other',
        origin: ORIGIN,
      }),
    )
    const link = root.querySelector('a.list-row') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe(`${url}&tack=t1`)
    expect(link.getAttribute('target')).toBeNull()
    expect(link.getAttribute('aria-label')?.startsWith('Ann, ')).toBe(true)
    expect(root.querySelector('.row-path')?.textContent).toBe('/other.html')
  })

  it('renders a javascript: url as plain text with no link', () => {
    const root = mount(
      h(ThreadRow, {
        thread: thread({ pageUrl: 'javascript:alert(1)', pagePath: '/x' }),
        now,
        unread: false,
        place: 'other',
      }),
    )
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('[href]')).toBeNull()
    expect(root.querySelector('.list-row.static')?.textContent).toContain('Ann')
  })

  it('leads with the comment, adds the latest reply and never shows the element', () => {
    const replied = mount(
      h(ThreadRow, {
        thread: thread({
          commentCount: 2,
          latestComment: { author: ben, body: 'Agreed, on it', createdAt: now },
        }),
        now,
        unread: false,
        place: 'pinned',
      }),
    )
    expect(replied.querySelector('.row-comment')?.textContent).toBe('Make this calmer')
    expect(replied.querySelector('.row-reply')?.textContent).toBe('Ben Ode: Agreed, on it')
    expect(replied.textContent).not.toContain('Too tight spacing')
    expect(replied.querySelector('.tag, .quote')).toBeNull()

    const single = mount(h(ThreadRow, { thread: thread(), now, unread: false, place: 'pinned' }))
    expect(single.querySelector('.row-comment')?.textContent).toBe('Make this calmer')
    expect(single.querySelector('.row-reply')).toBeNull()
  })

  it('shows the dot, the count above one and the size', () => {
    const root = mount(
      h(ThreadRow, {
        thread: thread({ commentCount: 4, size: 'tablet' }),
        now,
        unread: true,
        place: 'pinned',
        onChoose: vi.fn(),
      }),
    )
    expect(root.querySelector('button.list-row .dot')).not.toBeNull()
    expect(root.querySelector('.row-count')?.textContent).toBe('4')
    expect(root.querySelector('.row-side')?.textContent).toContain('tablet')
    const single = mount(h(ThreadRow, { thread: thread(), now, unread: false, place: 'pinned' }))
    expect(single.querySelector('.row-count')).toBeNull()
    expect(single.querySelector('.dot')).toBeNull()
  })
})

describe('list state', () => {
  function created(): ThreadDetail {
    return {
      ...thread({ id: 'new', createdBy: ben }),
      element: { text: 'Too tight spacing', values: {}, markup: '' },
      comments: [],
      events: [],
    }
  }

  function setup() {
    const state = createState()
    const api = {
      createThread: vi.fn(async () => created()),
      getThread: vi.fn(async () => created()),
    }
    state.attach(api as unknown as ThreadApi, null, 'pk_list')
    return { state, api }
  }

  it('mirrors seen state so an opened thread reads as seen without a reload', async () => {
    markSeen('pk_list', 'old', 5)
    const { state } = setup()
    expect(state.seenMap.value).toEqual({ old: 5 })
    state.open('new')
    await new Promise((r) => setTimeout(r, 0))
    expect(state.seenMap.value.new).toBe(created().lastActivityAt)
  })

  it('sets the viewer from their first thread', async () => {
    const { state } = setup()
    expect(state.me.value).toBeNull()
    state.draft.value = {
      el: document.body,
      x: 0,
      y: 0,
      anchor: thread().anchor,
      record: { text: '', values: {}, markup: '' },
      pageUrl: 'http://localhost:4173/basic.html',
      viewport: { width: 1280, height: 800 },
      theme: 'light',
    }
    expect(await state.submitDraft('Hi', 'Ben Ode')).toBe(true)
    expect(state.me.value).toEqual({ id: 'b1', name: 'Ben Ode' })
  })

  it('closes the list on entering comment mode and resets the status', () => {
    const { state } = setup()
    state.toggleList()
    state.setListStatus('resolved')
    state.toggleMode()
    expect(state.listOpen.value).toBe(false)
    expect(state.listStatus.value).toBe('open')
  })

  it('docks a thread in the list and goes back to the list', async () => {
    const { state } = setup()
    state.toggleList()
    state.openFromList('new', 'missing')
    expect(state.docked.value).toBe('missing')
    state.backToList()
    expect(state.openThreadId.value).toBeNull()
    expect(state.docked.value).toBeNull()
    expect(state.listOpen.value).toBe(true)
    expect(state.focusRequest.value).toEqual({ kind: 'pin', id: 'new' })
  })

  it('closing the list closes a docked thread and returns focus to the button', () => {
    const { state } = setup()
    state.toggleList()
    state.openFromList('new', 'hidden')
    state.toggleList()
    expect(state.openThreadId.value).toBeNull()
    expect(state.focusRequest.value).toEqual({ kind: 'comments' })
  })
})

describe('other-page hosts', () => {
  const remote = thread({
    pageUrl: 'https://preview-x.vercel.app/checkout?step=2',
    pagePath: '/checkout',
  })
  const local = thread({ pageUrl: `${ORIGIN}/checkout`, pagePath: '/checkout' })

  it('labels a cross-origin page with its host and a same-origin one with the path only', () => {
    expect(pageLabel(remote, ORIGIN)).toBe('preview-x.vercel.app/checkout')
    expect(pageLabel(local, ORIGIN)).toBe('/checkout')
  })

  it('shows the host on a cross-origin row and in its name, and keeps it a link', () => {
    const root = mount(
      h(ThreadRow, { thread: remote, now, unread: false, place: 'other', origin: ORIGIN }),
    )
    const link = root.querySelector('a.list-row') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('https://preview-x.vercel.app/checkout?step=2&tack=t1')
    expect(root.querySelector('.row-path')?.textContent).toBe('preview-x.vercel.app/checkout')
    expect(link.getAttribute('aria-label')).toContain('preview-x.vercel.app/checkout')
  })

  it('attaches the review code to a cross-origin row and leaves a same-origin one alone', () => {
    const remoteRoot = mount(
      h(ThreadRow, {
        thread: thread({
          pageUrl: 'https://preview-x.vercel.app/checkout?step=2&q=a+b#/pay',
          pagePath: '/checkout#/pay',
        }),
        now,
        unread: false,
        place: 'other',
        origin: ORIGIN,
        reviewCode: 'code 1&2',
      }),
    )
    expect(remoteRoot.querySelector('a.list-row')?.getAttribute('href')).toBe(
      'https://preview-x.vercel.app/checkout?step=2&q=a+b&review=code%201%262&tack=t1#/pay',
    )
    const bare = mount(
      h(ThreadRow, {
        thread: thread({ pageUrl: 'https://preview-x.vercel.app/checkout', pagePath: '/checkout' }),
        now,
        unread: false,
        place: 'other',
        origin: ORIGIN,
        reviewCode: 'abc',
      }),
    )
    expect(bare.querySelector('a.list-row')?.getAttribute('href')).toBe(
      'https://preview-x.vercel.app/checkout?review=abc&tack=t1',
    )
    const localRoot = mount(
      h(ThreadRow, {
        thread: local,
        now,
        unread: false,
        place: 'other',
        origin: ORIGIN,
        reviewCode: 'abc',
      }),
    )
    expect(localRoot.querySelector('a.list-row')?.getAttribute('href')).toBe(
      `${ORIGIN}/checkout?tack=t1`,
    )
  })

  it('shows only the path on a same-origin row', () => {
    const root = mount(
      h(ThreadRow, { thread: local, now, unread: false, place: 'other', origin: ORIGIN }),
    )
    expect(root.querySelector('.row-path')?.textContent).toBe('/checkout')
    const name = root.querySelector('a.list-row')?.getAttribute('aria-label') ?? ''
    expect(name.endsWith(', /checkout')).toBe(true)
    expect(name).not.toContain('localhost')
  })
})

describe('row actions', () => {
  it('opens a hidden or missing row docked, and a pinned or clipped one on the page', () => {
    const wide = { resolved: false, sheet: false }
    expect(rowAction('hidden', wide)).toBe('hidden')
    expect(rowAction('missing', wide)).toBe('missing')
    expect(rowAction('clipped', wide)).toBe('page')
    expect(rowAction('pinned', wide)).toBe('page')
    expect(rowAction('spot', wide)).toBe('page')
  })

  it('docks a resolved thread in the bottom sheet instead of floating it', () => {
    expect(rowAction('pinned', { resolved: true, sheet: true })).toBe('sheet')
    expect(rowAction('clipped', { resolved: true, sheet: true })).toBe('sheet')
    expect(rowAction('pinned', { resolved: true, sheet: false })).toBe('page')
    expect(rowAction('pinned', { resolved: false, sheet: true })).toBe('page')
  })

  it('switches to the sheet below the width where a card fits beside the list', () => {
    expect(sheetBelow()).toBe(300 + 2 * 8 + 340 + 16)
    expect(sheetBelow()).toBeGreaterThanOrEqual(640)
  })
})

describe('stateHref', () => {
  it('opens the saved state on the address you are on', () => {
    expect(stateHref('https://old-preview.test/p?state=b&n=1#/x', `${ORIGIN}/p?state=a#/x`)).toBe(
      `${ORIGIN}/p?state=b&n=1#/x`,
    )
    expect(stateHref(`${ORIGIN}/p`, `${ORIGIN}/p?state=a`)).toBe(`${ORIGIN}/p`)
    expect(stateHref('javascript:alert(1)', `${ORIGIN}/p`)).toBeNull()
  })
})

describe('seen pruning', () => {
  it('keeps only ids still in the project and writes only when something was removed', () => {
    markSeen('pk_prune', 'keep', 1)
    markSeen('pk_prune', 'gone', 2)
    const setItem = vi.spyOn(localStorage, 'setItem')
    expect(pruneSeen('pk_prune', new Set(['keep']))).toEqual({ keep: 1 })
    expect(setItem).toHaveBeenCalledTimes(1)
    expect(seen('pk_prune')).toEqual({ keep: 1 })
    setItem.mockClear()
    expect(pruneSeen('pk_prune', new Set(['keep', 'other']))).toEqual({ keep: 1 })
    expect(setItem).not.toHaveBeenCalled()
    setItem.mockRestore()
  })

  it('prunes through the state after the list loads', () => {
    markSeen('pk_state', 'a', 1)
    markSeen('pk_state', 'b', 2)
    const state = createState()
    state.attach({} as ThreadApi, null, 'pk_state')
    state.threads.value = [thread({ id: 'b' })]
    state.pruneSeen()
    expect(state.seenMap.value).toEqual({ b: 2 })
    expect(seen('pk_state')).toEqual({ b: 2 })
  })
})

describe('resolved cards and Escape', () => {
  function setup() {
    const state = createState()
    const getThread = vi.fn(async () => new Promise<never>(() => {}))
    state.attach({ getThread } as unknown as ThreadApi, null, 'pk_esc')
    state.threads.value = [thread({ id: 'done', status: 'resolved' }), thread({ id: 'live' })]
    return state
  }

  it('closes a resolved thread’s card when the list goes back to Open, and focuses Comments', () => {
    const state = setup()
    state.toggleList()
    state.setListStatus('resolved')
    state.pinClick(['done'])
    state.setListStatus('open')
    expect(state.openThreadId.value).toBeNull()
    expect(state.focusRequest.value).toEqual({ kind: 'comments' })
  })

  it('closes it when the list closes, but keeps a reopened or open thread', () => {
    const state = setup()
    state.toggleList()
    state.setListStatus('resolved')
    state.pinClick(['done'])
    state.toggleList()
    expect(state.openThreadId.value).toBeNull()

    state.toggleList()
    state.setListStatus('resolved')
    state.pinClick(['done'])
    state.threads.value = state.threads.value.map((t) => ({ ...t, status: 'open' as const }))
    state.setListStatus('open')
    expect(state.openThreadId.value).toBe('done')

    state.pinClick(['live'])
    state.toggleList()
    expect(state.openThreadId.value).toBe('live')
  })

  it('escapes the card first, then a docked thread back to the list, then the list', () => {
    const state = setup()
    state.toggleList()
    state.pinClick(['live'])
    expect(state.escape()).toBe(true)
    expect(state.openThreadId.value).toBeNull()
    expect(state.listOpen.value).toBe(true)
    state.openFromList('live', 'missing')
    expect(state.escape()).toBe(true)
    expect(state.docked.value).toBeNull()
    expect(state.listOpen.value).toBe(true)
    expect(state.escape()).toBe(true)
    expect(state.listOpen.value).toBe(false)
    expect(state.escape()).toBe(false)
  })
})
