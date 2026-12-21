import type { ThreadDetail, ThreadSummary } from '@stet/shared'
import { type ComponentChild, h, render } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createState, type ThreadApi } from '../src/state'
import { markSeen, seen } from '../src/storage'
import {
  elementTag,
  filterThreads,
  groupThreads,
  isUnread,
  MAX_ROWS,
  newestRows,
  quoteFor,
  rowLabel,
  ThreadRow,
} from '../src/ui/Sidebar'

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
})

const ann = { id: 'a1', name: 'Ann', isAgent: false }
const ben = { id: 'b1', name: 'Ben Ode', isAgent: false }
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
    ...overrides,
  }
}

const allFound = () => 'pinned' as const

describe('groupThreads', () => {
  it('puts a thread on another path under otherPages', () => {
    const groups = groupThreads([thread({ id: 'x', pagePath: '/other.html' })], {
      path: '/basic.html',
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
      { path: '/basic.html', resolved: (t) => status[t.id as keyof typeof status] },
    )
    expect(groups.notOnScreen.map((t) => t.id)).toEqual(['gone'])
    expect(groups.here.map((t) => t.id).sort()).toEqual(['shown', 'veiled'])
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
      { path: '/basic.html', resolved: allFound },
    )
    expect(groups.here.map((t) => t.id)).toEqual(['new', 'mid', 'old'])
    expect(groups.otherPages.map((t) => t.id)).toEqual(['o2', 'o1'])
  })
})

describe('filterThreads', () => {
  const tight = thread({ id: 'tight', element: { text: 'Too tight spacing', values: {} } })
  const loose = thread({
    id: 'loose',
    element: { text: 'Loose', values: {} },
    createdBy: ben,
    pagePath: '/pricing',
  })
  const done = thread({
    id: 'done',
    status: 'resolved',
    element: { text: 'tight too', values: {} },
  })
  const base = { query: '', status: 'open' as const, onlyMine: false, myId: null }
  const ids = (list: ThreadSummary[]) => list.map((t) => t.id)

  it('matches the element text case-insensitively', () => {
    expect(ids(filterThreads([tight, loose], { ...base, query: 'TIGHT' }))).toEqual(['tight'])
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

describe('isUnread', () => {
  it('is unread with no seen entry, read after markSeen, unread again when activity rises', () => {
    const t = thread({ createdBy: ben, lastActivityAt: 100 })
    expect(isUnread(t, seen('pk'), 'a1')).toBe(true)
    markSeen('pk', t.id, 100)
    expect(isUnread(t, seen('pk'), 'a1')).toBe(false)
    expect(isUnread({ ...t, lastActivityAt: 150 }, seen('pk'), 'a1')).toBe(true)
  })

  it('is read for the viewer’s own fresh thread, and unread once someone replies', () => {
    const mine = thread({ createdBy: ann, commentCount: 1 })
    expect(isUnread(mine, {}, 'a1')).toBe(false)
    expect(isUnread({ ...mine, commentCount: 2 }, {}, 'a1')).toBe(true)
    expect(isUnread(mine, {}, null)).toBe(true)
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
    })
    expect(rowLabel(t, now, { unread: true, otherPage: false })).toBe(
      'Ben Ode, 5m ago, "Too tight spacing", 3 comments, phone, unread',
    )
    expect(
      rowLabel(thread({ element: { text: '', values: {} }, pagePath: '/other.html' }), now, {
        unread: false,
        otherPage: true,
      }),
    ).toBe('Ann, 1m ago, h1, desktop, /other.html')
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
      }),
    )
    const link = root.querySelector('a.list-row') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe(url)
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
