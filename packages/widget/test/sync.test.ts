import type { Comment, ThreadDetail, ThreadSummary } from '@tack/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api'
import {
  createState,
  DELETED_NOTICE,
  NOTICE_MS,
  summaryKey,
  type ThreadApi,
  toSummary,
} from '../src/state'
import { markSeen, seen } from '../src/storage'
import {
  checkRoute,
  createRefresher,
  createTeardown,
  mergeThreads,
  safe,
  startSync,
  UNREACHABLE,
  watchRoute,
} from '../src/sync'

let visibility: DocumentVisibilityState = 'visible'

function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

function deferred<T = void>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('startSync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('refreshes every 30 seconds, measured from the end of the last refresh', async () => {
    const refresh = vi.fn(async () => {})
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(refresh).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(90_000)
    expect(refresh).toHaveBeenCalledTimes(5)
    stop()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(refresh).toHaveBeenCalledTimes(5)
  })

  it('refreshes once when the browser comes back online, never two at once', async () => {
    const slow = deferred()
    const refresh = vi.fn(() =>
      refresh.mock.calls.length === 1 ? slow.promise : Promise.resolve(),
    )
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(1_000)
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(1)
    slow.resolve()
    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(2)
    stop()
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('comes back online without waiting for the back-off', async () => {
    const refresh = vi.fn(async (): Promise<void> => {
      throw new ApiError(0, 'network')
    })
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(30_000)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(2)
    refresh.mockImplementation(async () => {})
    window.dispatchEvent(new Event('online'))
    expect(refresh).toHaveBeenCalledTimes(3)
    stop()
  })

  it('keeps polling when the system clock jumps', async () => {
    const refresh = vi.fn(async () => {})
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(10_000)
    vi.setSystemTime(Date.now() - 86_400_000)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(refresh).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() - 86_400_000)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(2)
    vi.setSystemTime(Date.now() - 86_400_000)
    window.dispatchEvent(new Event('focus'))
    expect(refresh).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5_001)
    window.dispatchEvent(new Event('focus'))
    expect(refresh).toHaveBeenCalledTimes(3)
    stop()
  })

  it('waits 30 seconds after a slow refresh ends before the next one', async () => {
    const slow = deferred()
    const refresh = vi.fn(() =>
      refresh.mock.calls.length === 1 ? slow.promise : Promise.resolve(),
    )
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_000)
    slow.resolve()
    await vi.advanceTimersByTimeAsync(29_999)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(refresh).toHaveBeenCalledTimes(2)
    stop()
  })

  it('does nothing while the tab is hidden', async () => {
    const refresh = vi.fn(async () => {})
    const stop = startSync(refresh)
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(300_000)
    expect(refresh).toHaveBeenCalledTimes(0)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(0)
    stop()
  })

  it('refreshes once on becoming visible after 10 seconds, not after 2', async () => {
    const refresh = vi.fn(async () => {})
    const stop = startSync(refresh)
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(2_000)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(0)
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(8_000)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(1)
    stop()
  })

  it('keeps the 30 second rhythm when a focus comes inside the 5 second guard', async () => {
    const refresh = vi.fn(async () => {})
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(5_000)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(1)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(refresh).toHaveBeenCalledTimes(2)
    stop()
  })

  it('never runs two refreshes at once', async () => {
    const slow = deferred()
    const refresh = vi.fn(() => slow.promise)
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    window.dispatchEvent(new Event('focus'))
    setVisibility('hidden')
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(refresh).toHaveBeenCalledTimes(1)
    stop()
    slow.resolve()
  })

  it('backs off 30, 60, 120, 300, 300 after failures and returns to 30 after a success', async () => {
    let failing = true
    const starts: number[] = []
    const refresh = vi.fn(async () => {
      starts.push(Date.now())
      if (failing) throw new ApiError(0, 'network')
    })
    const t0 = Date.now()
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(30_000 + 30_000 + 60_000 + 120_000 + 300_000 + 300_000)
    const gaps = starts.map((at, i) => at - (i === 0 ? t0 : starts[i - 1]))
    expect(gaps).toEqual([30_000, 30_000, 60_000, 120_000, 300_000, 300_000])
    failing = false
    await vi.advanceTimersByTimeAsync(300_000)
    expect(refresh).toHaveBeenCalledTimes(7)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(8)
    stop()
  })

  it('starts the back-off at 60 seconds when rate limited', async () => {
    const starts: number[] = []
    const refresh = vi.fn(async () => {
      starts.push(Date.now())
      throw new ApiError(429, 'rate_limited')
    })
    const t0 = Date.now()
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(30_000 + 60_000 + 120_000)
    expect(starts.map((at, i) => at - (i === 0 ? t0 : starts[i - 1]))).toEqual([
      30_000, 60_000, 120_000,
    ])
    stop()
  })

  it('allows a focus refresh at most once per 30 seconds while failing', async () => {
    const refresh = vi.fn(async () => {
      throw new ApiError(503, 'bad_response')
    })
    const stop = startSync(refresh)
    await vi.advanceTimersByTimeAsync(30_000)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(refresh).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(10_000)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(19_999)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(3)
    window.dispatchEvent(new Event('focus'))
    setVisibility('hidden')
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(3)
    stop()
  })

  it('removes its window and document listeners and its timers when stopped', async () => {
    const targets = [window, document] as const
    const spies = targets.map((target) => ({
      added: vi.spyOn(target, 'addEventListener'),
      removed: vi.spyOn(target, 'removeEventListener'),
    }))
    const refresh = vi.fn(async () => {})
    const stop = startSync(refresh)
    expect(spies[0].added.mock.calls.map((c) => c[0])).toEqual(['focus', 'online'])
    expect(spies[1].added.mock.calls.map((c) => c[0])).toEqual(['visibilitychange'])
    stop()
    for (const { added, removed } of spies) {
      expect(removed.mock.calls.map((c) => c.slice(0, 2))).toEqual(
        added.mock.calls.map((c) => c.slice(0, 2)),
      )
    }
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the 30 second schedule through bug-class refreshes and shows the line on the third', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const status = vi.fn()
    const starts: number[] = []
    const run = vi.fn(async () => {
      starts.push(Date.now())
      throw new TypeError('sync-test bug in refresh')
    })
    const t0 = Date.now()
    const stop = startSync(createRefresher(run, { end: vi.fn(), paused: vi.fn(), status }))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(starts.map((at, i) => at - (i === 0 ? t0 : starts[i - 1]))).toEqual([30_000, 30_000])
    expect(status).not.toHaveBeenCalledWith(UNREACHABLE)
    await vi.advanceTimersByTimeAsync(30_000)
    stop()
    expect(starts.map((at, i) => at - (i === 0 ? t0 : starts[i - 1]))).toEqual([
      30_000, 30_000, 30_000,
    ])
    expect(status).toHaveBeenCalledTimes(1)
    expect(status).toHaveBeenLastCalledWith(UNREACHABLE)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('[tack]', expect.any(TypeError))
  })
})

describe('createRefresher', () => {
  function setup(run: () => Promise<unknown>) {
    const end = vi.fn()
    const paused = vi.fn()
    const status = vi.fn()
    return { refresh: createRefresher(run, { end, paused, status }), end, paused, status }
  }

  it('shows the status line only after two failures in a row and clears it on success', async () => {
    let fail = true
    const { refresh, status } = setup(async () => {
      if (fail) throw new ApiError(0, 'network')
    })
    await expect(refresh()).rejects.toBeInstanceOf(ApiError)
    expect(status).not.toHaveBeenCalledWith(UNREACHABLE)
    await expect(refresh()).rejects.toBeInstanceOf(ApiError)
    expect(status).toHaveBeenLastCalledWith(UNREACHABLE)
    fail = false
    await refresh()
    expect(status).toHaveBeenLastCalledWith(null)
    fail = true
    await expect(refresh()).rejects.toBeInstanceOf(ApiError)
    expect(status).toHaveBeenLastCalledWith(null)
  })

  it('leaves quietly when the space is paused, without forgetting the code', async () => {
    const { refresh, end, paused, status } = setup(async () => {
      throw new ApiError(403, 'space_paused')
    })
    await refresh()
    expect(paused).toHaveBeenCalledOnce()
    expect(end).not.toHaveBeenCalled()
    expect(status).not.toHaveBeenCalled()
  })

  it('a single blip between successes shows nothing', async () => {
    let calls = 0
    const { refresh, status } = setup(async () => {
      if (++calls % 2 === 0) throw new ApiError(502, 'bad_response')
    })
    for (let i = 0; i < 6; i++) await refresh().catch(() => {})
    expect(status).not.toHaveBeenCalledWith(UNREACHABLE)
  })

  it('stays quiet when rate limited', async () => {
    const { refresh, status } = setup(async () => {
      throw new ApiError(429, 'rate_limited')
    })
    for (let i = 0; i < 4; i++) await refresh().catch(() => {})
    expect(status).not.toHaveBeenCalledWith(UNREACHABLE)
  })

  it('ends on 401 and on an unknown project', async () => {
    for (const error of [
      new ApiError(401, 'review_code_required'),
      new ApiError(404, 'unknown_project'),
    ]) {
      const { refresh, end, status } = setup(async () => {
        throw error
      })
      await refresh()
      expect(end).toHaveBeenCalledTimes(1)
      expect(status).not.toHaveBeenCalled()
    }
  })

  it('treats other 4xx answers as ordinary failures', async () => {
    const { refresh, end, status } = setup(async () => {
      throw new ApiError(403, 'forbidden')
    })
    await expect(refresh()).rejects.toBeInstanceOf(ApiError)
    await expect(refresh()).rejects.toBeInstanceOf(ApiError)
    expect(end).not.toHaveBeenCalled()
    expect(status).toHaveBeenLastCalledWith(UNREACHABLE)
  })

  it('shows the status line after three bug-class refreshes in a row and clears it on success', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let bug = true
    const { refresh, status } = setup(async () => {
      if (bug) throw new TypeError('sync-test repeated bug')
    })
    await refresh()
    await refresh()
    expect(status).not.toHaveBeenCalled()
    await refresh()
    expect(status).toHaveBeenLastCalledWith(UNREACHABLE)
    bug = false
    await refresh()
    expect(status).toHaveBeenLastCalledWith(null)
    bug = true
    await refresh()
    await refresh()
    expect(status).toHaveBeenLastCalledWith(null)
  })

  it('resets the bug count on an ApiError failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const sequence = ['bug', 'api', 'bug', 'bug']
    const { refresh, status } = setup(async () => {
      if (sequence.shift() === 'bug') throw new TypeError('sync-test bug then api')
      throw new ApiError(0, 'network')
    })
    for (let i = 0; i < 4; i++) await refresh().catch(() => {})
    expect(status).not.toHaveBeenCalledWith(UNREACHABLE)
  })

  it('reports a non-ApiError and resolves without touching the status line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { refresh, end, status } = setup(async () => {
      throw new TypeError('sync-test refresher bug')
    })
    await expect(refresh()).resolves.toBeUndefined()
    await expect(refresh()).resolves.toBeUndefined()
    expect(status).not.toHaveBeenCalled()
    expect(end).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

function summary(id: string, overrides: Partial<ThreadSummary> = {}): ThreadSummary {
  return {
    id,
    pagePath: '/',
    pageUrl: 'http://localhost:3000/',
    anchor: { selector: 'h1', text: '', index: 0, offsetX: 50, offsetY: 50 },
    element: { text: '', values: {} },
    viewport: { width: 1024, height: 768 },
    size: 'desktop',
    theme: 'light',
    deployVersion: null,
    kind: null,
    status: 'open',
    createdBy: {
      id: 'a1',
      name: 'Ann',
      isAgent: false,
      picture: null,
      signedIn: false,
      guest: false,
    },
    createdAt: 10,
    resolvedBy: null,
    resolvedAt: null,
    resolvedVersion: null,
    resolvedChanges: null,
    commentCount: 1,
    lastActivityAt: 10,
    firstComment: { author: ann, body: 'First', createdAt: 10 },
    latestComment: { author: ann, body: 'First', createdAt: 10 },
    ...overrides,
  }
}

describe('mergeThreads', () => {
  it('takes the server list unless the local copy is newer', () => {
    const local = [summary('t1'), summary('t2', { status: 'resolved' }), summary('t3')]
    const server = [summary('t1', { commentCount: 2 }), summary('t2'), summary('t4')]
    const merged = mergeThreads(local, server, (id) => id === 't2')
    expect(merged.map((t) => [t.id, t.status, t.commentCount])).toEqual([
      ['t1', 'open', 2],
      ['t2', 'resolved', 1],
      ['t4', 'open', 1],
    ])
  })

  it('keeps local threads missing from a capped list', () => {
    const local = [summary('mine'), summary('t1'), summary('old')]
    const server = [summary('t1', { commentCount: 4 })]
    expect(mergeThreads(local, server, () => false, true).map((t) => t.id)).toEqual([
      't1',
      'mine',
      'old',
    ])
    expect(mergeThreads(local, server, () => false, false).map((t) => t.id)).toEqual(['t1'])
  })

  it('keeps a thread made locally during the refresh and drops one deleted locally', () => {
    const local = [summary('new'), summary('t1')]
    const server = [summary('t1'), summary('gone')]
    const merged = mergeThreads(local, server, (id) => id === 'new' || id === 'gone')
    expect(merged.map((t) => t.id)).toEqual(['new', 't1'])
  })
})

const ann = { id: 'a1', name: 'Ann', isAgent: false, picture: null, signedIn: false, guest: false }
const ben = { id: 'b1', name: 'Ben', isAgent: false, picture: null, signedIn: false, guest: false }

function comment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 'c1',
    threadId: 't1',
    author: ann,
    body: 'First',
    createdAt: 10,
    editedAt: null,
    mine: false,
    reactions: [],
    ...overrides,
  }
}

function detail(id: string, overrides: Partial<ThreadDetail> = {}): ThreadDetail {
  const { element: _e, firstComment: _f, latestComment: _l, ...rest } = summary(id)
  return {
    ...rest,
    element: { text: '', values: {}, markup: '' },
    comments: [comment({ threadId: id })],
    events: [{ id: `e-${id}`, type: 'created', actor: ann, createdAt: 10 }],
    ...overrides,
  }
}

function serverWith(initial: ThreadDetail[]) {
  const server = new Map(initial.map((t) => [t.id, t]))
  let list: () => Promise<ThreadSummary[]> = async () => [...server.values()].map(toSummary)
  const api = {
    listThreads: vi.fn((_status: 'all') => list()),
    getThread: vi.fn(async (id: string) => {
      const found = server.get(id)
      if (!found) throw new ApiError(404, 'not_found')
      return found
    }),
    resolve: vi.fn(async (id: string) => {
      const found = server.get(id) as ThreadDetail
      const resolved = {
        ...found,
        status: 'resolved' as const,
        resolvedBy: ann,
        lastActivityAt: 70,
      }
      server.set(id, resolved)
      return resolved
    }),
    reply: vi.fn(),
    editComment: vi.fn(),
    deleteComment: vi.fn(),
    deleteThread: vi.fn(),
    reopen: vi.fn(),
    react: vi.fn(),
    createThread: vi.fn(),
  }
  const state = createState()
  state.attach(api as unknown as ThreadApi, null, 'pk_test')
  state.me.value = {
    id: 'a1',
    name: 'Ann',
    picture: null,
    isOwner: false,
    isBlocked: false,
    guest: false,
  }
  state.threads.value = initial.map(toSummary)
  return {
    state,
    api,
    server,
    setList(next: () => Promise<ThreadSummary[]>) {
      list = next
    },
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('state.refresh', () => {
  it('replaces summaries and refetches the open thread, keeping typed drafts', async () => {
    const { state, server, api } = serverWith([detail('t1'), detail('t2')])
    state.open('t1')
    await flush()
    state.setReply('t1', 'half typed')
    state.setEditing('t1', { commentId: 'c1', text: 'my edit' })
    server.set(
      't1',
      detail('t1', {
        commentCount: 2,
        lastActivityAt: 50,
        comments: [
          comment({ body: 'Changed by Ann elsewhere', editedAt: 40 }),
          comment({ id: 'c2', author: ben, body: 'From Ben', createdAt: 50 }),
        ],
      }),
    )
    server.set('t2', detail('t2', { status: 'resolved' }))
    await state.refresh()
    expect(api.getThread).toHaveBeenLastCalledWith('t1')
    expect(state.openDetail.value?.comments.map((c) => c.body)).toEqual([
      'Changed by Ann elsewhere',
      'From Ben',
    ])
    expect(state.threads.value.find((t) => t.id === 't2')?.status).toBe('resolved')
    expect(state.threads.value.find((t) => t.id === 't1')?.commentCount).toBe(2)
    expect(state.drafts.value.t1).toEqual({
      reply: 'half typed',
      editing: { commentId: 'c1', text: 'my edit' },
    })
  })

  it('closes the open card quietly when someone else deleted its thread', async () => {
    const { state, server } = serverWith([detail('t1'), detail('t2')])
    state.open('t1')
    await flush()
    server.delete('t1')
    await state.refresh()
    expect(state.openThreadId.value).toBeNull()
    expect(state.openDetail.value).toBeNull()
    expect(state.threadError.value).toBeNull()
    expect(state.error.value).toBeNull()
    expect(state.threads.value.map((t) => t.id)).toEqual(['t2'])
  })

  it('says the comment was deleted for 6 seconds when a typed reply went with it', async () => {
    const { state, server } = serverWith([detail('t1'), detail('t2')])
    state.open('t1')
    await flush()
    state.setReply('t1', 'never sent')
    server.delete('t1')
    vi.useFakeTimers()
    await state.refresh()
    expect(state.openThreadId.value).toBeNull()
    expect(state.drafts.value.t1).toBeUndefined()
    expect(state.notice.value).toBe(DELETED_NOTICE)
    vi.advanceTimersByTime(NOTICE_MS - 1)
    expect(state.notice.value).toBe(DELETED_NOTICE)
    vi.advanceTimersByTime(1)
    expect(state.notice.value).toBeNull()
  })

  it('keeps the deleted notice and the unreachable line as separate state', async () => {
    const { state, server } = serverWith([detail('t1')])
    state.open('t1')
    await flush()
    state.setReply('t1', 'lost')
    state.error.value = UNREACHABLE
    server.delete('t1')
    vi.useFakeTimers()
    await state.refresh()
    expect(state.notice.value).toBe(DELETED_NOTICE)
    expect(state.error.value).toBe(UNREACHABLE)
    vi.advanceTimersByTime(NOTICE_MS)
    expect(state.notice.value).toBeNull()
    expect(state.error.value).toBe(UNREACHABLE)
  })

  it('compares a server list row with a summary rebuilt from its detail by fields', async () => {
    const { state, api } = serverWith([detail('t1')])
    state.open('t1')
    await flush()
    const rebuilt = state.threads.value[0]
    expect(Object.keys(rebuilt).indexOf('element')).not.toBe(4)
    const ann = {
      id: 'a1',
      name: 'Ann',
      isAgent: false,
      picture: null,
      signedIn: false,
      guest: false,
    }
    const row: ThreadSummary = {
      id: 't1',
      pagePath: '/',
      pageUrl: 'http://localhost:3000/',
      anchor: { selector: 'h1', text: '', index: 0, offsetX: 50, offsetY: 50 },
      element: { text: '', values: {} },
      viewport: { width: 1024, height: 768 },
      size: 'desktop',
      theme: 'light',
      deployVersion: null,
      kind: null,
      status: 'open',
      createdBy: ann,
      createdAt: 10,
      resolvedBy: null,
      resolvedAt: null,
      resolvedVersion: null,
      resolvedChanges: null,
      commentCount: 1,
      lastActivityAt: 10,
      firstComment: { author: ann, body: 'First', createdAt: 10 },
      latestComment: { author: ann, body: 'First', createdAt: 10 },
    }
    expect(Object.keys(row).indexOf('element')).toBe(4)
    expect(JSON.stringify(row)).not.toBe(JSON.stringify(rebuilt))
    expect(summaryKey(row)).toBe(summaryKey(rebuilt))
    expect(summaryKey({ ...row, commentCount: 2 })).not.toBe(summaryKey(rebuilt))
    expect(summaryKey({ ...row, createdBy: { ...ann, name: 'Annie' } })).not.toBe(
      summaryKey(rebuilt),
    )
    expect(api.getThread).toHaveBeenCalledTimes(1)
  })

  it('leaves cluster details alone after a refresh with unchanged data', async () => {
    const { state, api, setList, server } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    const details = state.listDetails.value
    expect(Object.keys(details).sort()).toEqual(['t1', 't2'])
    const rows = [...server.values()].map((t) => {
      const { id, pagePath, pageUrl, anchor, element, ...tail } = toSummary(t)
      return { id, pagePath, pageUrl, anchor, element, ...tail }
    })
    setList(async () => rows)
    api.getThread.mockClear()
    await state.refresh()
    await state.refresh()
    await flush()
    expect(api.getThread).not.toHaveBeenCalled()
    expect(state.listDetails.value).toBe(details)
  })

  it('keeps a stale detail after a failed refetch and tries again on the next refresh', async () => {
    const { state, server, api } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    const oldT2 = state.listDetails.value.t2
    const changed = detail('t2', { commentCount: 2, lastActivityAt: 80 })
    server.set('t2', changed)
    api.getThread.mockClear()
    api.getThread.mockImplementationOnce(async () => {
      throw new ApiError(0, 'network')
    })
    await state.refresh()
    await flush()
    expect(api.getThread.mock.calls).toEqual([['t2']])
    expect(state.isStale('t2')).toBe(true)
    expect(state.listDetails.value.t2).toBe(oldT2)
    expect(state.listFailed.value).toEqual(['t2'])
    await state.refresh()
    await flush()
    expect(api.getThread.mock.calls).toEqual([['t2'], ['t2']])
    expect(state.isStale('t2')).toBe(false)
    expect(state.listDetails.value.t2).toBe(changed)
    expect(state.listFailed.value).toEqual([])
    await state.refresh()
    await flush()
    expect(api.getThread).toHaveBeenCalledTimes(2)
  })

  it('refetches a member that changed while a card was open inside the cluster on Back', async () => {
    const { state, server, api } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    state.open('t1')
    await flush()
    const changed = detail('t2', { commentCount: 3, lastActivityAt: 85 })
    server.set('t2', changed)
    api.getThread.mockClear()
    await state.refresh()
    await flush()
    expect(api.getThread.mock.calls).toEqual([['t1']])
    expect(state.isStale('t2')).toBe(true)
    state.back()
    await flush()
    expect(api.getThread.mock.calls).toEqual([['t1'], ['t2']])
    expect(state.listDetails.value.t2).toBe(changed)
    expect(state.isStale('t2')).toBe(false)
  })

  it('sends one request per stale member while a refetch is in flight', async () => {
    const { state, server, api } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    const changed = detail('t2', { commentCount: 2, lastActivityAt: 80 })
    server.set('t2', changed)
    const pending = deferred<ThreadDetail>()
    api.getThread.mockClear()
    api.getThread.mockImplementationOnce(() => pending.promise)
    await state.refresh()
    await state.refresh()
    expect(api.getThread).toHaveBeenCalledTimes(1)
    pending.resolve(changed)
    await flush()
    expect(state.listDetails.value.t2).toBe(changed)
  })

  it('drops a removed thread from the stale set', async () => {
    const { state, server } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    state.open('t1')
    await flush()
    server.set('t2', detail('t2', { commentCount: 2, lastActivityAt: 80 }))
    await state.refresh()
    expect(state.isStale('t2')).toBe(true)
    server.delete('t2')
    await state.refresh()
    expect(state.isStale('t2')).toBe(false)
    expect(state.listDetails.value.t2).toBeUndefined()
  })

  it('clears the stale set on stop', async () => {
    const { state, server } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    state.open('t1')
    await flush()
    server.set('t2', detail('t2', { commentCount: 2, lastActivityAt: 80 }))
    await state.refresh()
    expect(state.isStale('t2')).toBe(true)
    state.stop()
    expect(state.isStale('t2')).toBe(false)
  })

  it('keeps a changed cluster detail on screen until its refetch replaces it', async () => {
    const { state, server, api } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    const oldT2 = state.listDetails.value.t2
    const pending = deferred<ThreadDetail>()
    const changed = detail('t2', { commentCount: 2, lastActivityAt: 80 })
    server.set('t2', changed)
    api.getThread.mockImplementationOnce(() => pending.promise)
    await state.refresh()
    expect(state.listDetails.value.t2).toBe(oldT2)
    pending.resolve(changed)
    await flush()
    expect(state.listDetails.value.t2).toBe(changed)
  })

  it('at the 500 cap keeps missing local threads, refetches the open one, and only a 404 closes it', async () => {
    const { state, server, setList, api } = serverWith([detail('t1'), detail('t2')])
    state.open('t1')
    await flush()
    state.setReply('t2', 'kept beyond the cap')
    const full = Array.from({ length: 500 }, (_, i) => summary(`s${i}`))
    setList(async () => full)
    server.set('t1', detail('t1', { commentCount: 2 }))
    api.getThread.mockClear()
    await state.refresh()
    expect(state.threads.value.map((t) => t.id)).toEqual(expect.arrayContaining(['t1', 't2']))
    expect(state.threads.value).toHaveLength(502)
    expect(api.getThread).toHaveBeenCalledWith('t1')
    expect(state.openThreadId.value).toBe('t1')
    expect(state.openDetail.value?.commentCount).toBe(2)
    expect(state.drafts.value.t2?.reply).toBe('kept beyond the cap')
    server.delete('t1')
    await state.refresh()
    expect(state.openThreadId.value).toBeNull()
    expect(state.threads.value.some((t) => t.id === 't1')).toBe(false)
  })

  it('applies the merge atomically: a throw midway leaves state unchanged', async () => {
    const { state, server, setList } = serverWith([detail('t1'), detail('t2')])
    state.setReply('t2', 'draft')
    const before = state.threads.value
    server.delete('t2')
    setList(async () => [summary('t1', { commentCount: 9 }), null as unknown as ThreadSummary])
    await expect(state.refresh()).rejects.toBeInstanceOf(TypeError)
    expect(state.threads.value).toBe(before)
    expect(state.drafts.value.t2?.reply).toBe('draft')
  })

  it('sends no follow-up request in the delete path after teardown', async () => {
    const { state, api } = serverWith([detail('t1')])
    state.open('t1')
    await flush()
    const deleted = deferred<void>()
    api.deleteComment.mockImplementationOnce(() => deleted.promise)
    api.getThread.mockClear()
    const deleting = state.deleteComment('c1')
    state.stop()
    deleted.resolve()
    expect(await deleting).toBe(false)
    await flush()
    expect(api.getThread).not.toHaveBeenCalled()
  })

  it("asks the card to focus only on the person's own actions", async () => {
    const { state, server } = serverWith([detail('t1'), detail('t2'), detail('t3')])
    const start = state.cardFocus.value
    state.pinClick(['t1', 't2', 't3'])
    expect(state.cardFocus.value).toBe(start + 1)
    await flush()
    server.delete('t2')
    await state.refresh()
    await flush()
    expect(state.openCluster.value).toEqual(['t1', 't3'])
    expect(state.cardFocus.value).toBe(start + 1)
    state.open('t1')
    expect(state.cardFocus.value).toBe(start + 2)
    state.back()
    expect(state.cardFocus.value).toBe(start + 3)
  })

  it('refetches cluster details whose summary changed', async () => {
    const { state, server, api } = serverWith([detail('t1'), detail('t2')])
    state.pinClick(['t1', 't2'])
    await flush()
    expect(Object.keys(state.listDetails.value).sort()).toEqual(['t1', 't2'])
    server.set(
      't2',
      detail('t2', {
        commentCount: 2,
        lastActivityAt: 90,
        comments: [comment({ threadId: 't2' }), comment({ id: 'c9', threadId: 't2', body: 'New' })],
      }),
    )
    api.getThread.mockClear()
    await state.refresh()
    expect(api.getThread.mock.calls).toEqual([['t2']])
    await flush()
    expect(state.listDetails.value.t2?.comments.map((c) => c.body)).toEqual(['First', 'New'])
    expect(state.listDetails.value.t1).toBeDefined()
  })

  it('prunes drafts of threads that no longer exist and leaves the new comment draft alone', async () => {
    const { state, server } = serverWith([detail('t1'), detail('t2')])
    state.setReply('t2', 'for t2')
    state.setReply('t9', 'for a thread nobody has')
    const draft = {
      el: document.body,
      x: 1,
      y: 2,
      anchor: detail('t1').anchor,
      record: detail('t1').element,
      pageUrl: 'http://localhost:3000/',
      viewport: { width: 1, height: 1 },
      theme: 'light' as const,
    }
    state.draft.value = draft
    server.delete('t2')
    await state.refresh()
    expect(state.drafts.value).toEqual({})
    expect(state.draft.value).toBe(draft)
  })

  it('does not let an older refresh overwrite a newer local write', async () => {
    const { state, setList, server } = serverWith([detail('t1'), detail('t2')])
    state.open('t1')
    await flush()
    const stale = [...server.values()].map(toSummary)
    const pending = deferred<ThreadSummary[]>()
    setList(() => pending.promise)
    const refreshing = state.refresh()
    expect(await state.resolve()).toBe(true)
    expect(state.threads.value.find((t) => t.id === 't1')?.status).toBe('resolved')
    pending.resolve(stale.map((t) => (t.id === 't2' ? { ...t, commentCount: 5 } : t)))
    await refreshing
    expect(state.threads.value.find((t) => t.id === 't1')?.status).toBe('resolved')
    expect(state.threads.value.find((t) => t.id === 't2')?.commentCount).toBe(5)
  })

  it('a refresh started after the local write does replace the thread', async () => {
    const { state, server } = serverWith([detail('t1')])
    state.open('t1')
    await flush()
    await state.resolve()
    server.set('t1', detail('t1', { status: 'open', commentCount: 3 }))
    await state.refresh()
    expect(state.threads.value[0]).toMatchObject({ status: 'open', commentCount: 3 })
  })

  it('prunes seen state after a refresh, except when the list is at the 500 limit', async () => {
    const { state, setList } = serverWith([detail('t1')])
    markSeen('pk_test', 't1', 10)
    markSeen('pk_test', 'beyond', 10)
    setList(async () => Array.from({ length: 500 }, (_, i) => summary(`s${i}`)))
    await state.refresh()
    expect(seen('pk_test')).toEqual({ t1: 10, beyond: 10 })
    setList(async () => [summary('t1')])
    await state.refresh()
    expect(seen('pk_test')).toEqual({ t1: 10 })
  })

  it('writes nothing to storage or state after stop', async () => {
    const { state, server, api, setList } = serverWith([detail('t1')])
    state.attach(api as unknown as ThreadApi, null, 'pk_stop')
    const thread = deferred<ThreadDetail>()
    api.getThread.mockImplementationOnce(() => thread.promise)
    state.open('t1')
    const listed = deferred<ThreadSummary[]>()
    setList(() => listed.promise)
    const refreshing = state.refresh()
    const replied = deferred<Comment>()
    api.reply.mockImplementationOnce(() => replied.promise)
    const replying = state.reply('Late reply')
    server.set('t1', detail('t1'))
    state.stop()
    thread.resolve(detail('t1', { lastActivityAt: 99 }))
    listed.resolve([])
    replied.resolve(
      comment({
        id: 'c5',
        mine: true,
        author: {
          id: 'z1',
          name: 'Zed',
          isAgent: false,
          picture: null,
          signedIn: false,
          guest: false,
        },
      }),
    )
    await refreshing
    expect(await replying).toBe(false)
    await flush()
    expect(api.reply).toHaveBeenCalledTimes(1)
    expect(seen('pk_stop')).toEqual({})
    expect(state.threads.value.map((t) => t.id)).toEqual(['t1'])
    expect(state.openDetail.value).toBeNull()
  })

  it('rethrows a list failure and leaves the threads as they were', async () => {
    const { state, setList } = serverWith([detail('t1')])
    setList(async () => {
      throw new ApiError(0, 'network')
    })
    await expect(state.refresh()).rejects.toBeInstanceOf(ApiError)
    expect(state.threads.value.map((t) => t.id)).toEqual(['t1'])
  })
})

describe('state.routeChanged', () => {
  it('closes the card and docked view, keeps the list, the composer and drafts', async () => {
    const { state } = serverWith([detail('t1')])
    state.listOpen.value = true
    state.openFromList('t1', 'hidden')
    await flush()
    state.setReply('t1', 'kept')
    const draft = { pageUrl: 'http://localhost:3000/' } as never
    state.draft.value = draft
    history.pushState({}, '', '/elsewhere?tab=2')
    state.routeChanged()
    expect(state.path.value).toBe('/elsewhere')
    expect(state.stateKey.value).toBe('tab=2')
    expect(state.openThreadId.value).toBeNull()
    expect(state.docked.value).toBeNull()
    expect(state.listOpen.value).toBe(true)
    expect(state.draft.value).toBe(draft)
    expect(state.drafts.value.t1?.reply).toBe('kept')
    history.pushState({}, '', '/')
  })
})

async function withHashChange(change: () => void) {
  const fired = new Promise<void>((resolve) =>
    window.addEventListener('hashchange', () => resolve(), { once: true }),
  )
  change()
  await fired
}

describe('watchRoute', () => {
  beforeEach(() => {
    history.replaceState({}, '', '/start')
    vi.useFakeTimers()
  })

  it('fires once per path or state change and not for a hash or tracking change', async () => {
    const seenHrefs: string[] = []
    const stop = watchRoute((href) => seenHrefs.push(new URL(href).pathname))
    const nativePush = History.prototype.pushState
    history.pushState({}, '', '/next')
    await vi.advanceTimersByTimeAsync(500)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(seenHrefs).toEqual(['/next'])
    history.pushState({}, '', '/next?utm_source=x')
    await withHashChange(() => history.pushState({}, '', '/next?utm_source=x#section'))
    await vi.advanceTimersByTimeAsync(1_000)
    window.dispatchEvent(new Event('popstate'))
    expect(seenHrefs).toEqual(['/next'])
    await withHashChange(() => history.pushState({}, '', '/next?tab=2'))
    expect(seenHrefs).toEqual(['/next', '/next'])
    seenHrefs.pop()
    history.replaceState({}, '', '/again')
    await vi.advanceTimersByTimeAsync(500)
    expect(seenHrefs).toEqual(['/next', '/again'])
    checkRoute()
    expect(seenHrefs).toEqual(['/next', '/again'])
    await vi.advanceTimersByTimeAsync(1_000)
    window.dispatchEvent(new Event('hashchange'))
    expect(seenHrefs).toEqual(['/next', '/again'])
    expect(history.pushState).toBe(nativePush)
    stop()
    history.pushState({}, '', '/after-stop')
    await vi.advanceTimersByTimeAsync(1_000)
    checkRoute()
    expect(seenHrefs).toEqual(['/next', '/again'])
  })

  it('treats a hash route as a path change', async () => {
    const seenHrefs: string[] = []
    const stop = watchRoute((href) => seenHrefs.push(href))
    await withHashChange(() => history.pushState({}, '', '/start#/settings'))
    expect(seenHrefs).toEqual([`${location.origin}/start#/settings`])
    await withHashChange(() => history.replaceState({}, '', '/start'))
    expect(seenHrefs).toHaveLength(2)
    stop()
  })

  it('polls only while the tab is visible', async () => {
    const onChange = vi.fn()
    const stop = watchRoute(onChange)
    setVisibility('hidden')
    expect(vi.getTimerCount()).toBe(0)
    history.pushState({}, '', '/while-hidden')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(onChange).not.toHaveBeenCalled()
    setVisibility('visible')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)
    stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('safe', () => {
  it('catches and logs a repeating error message once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const boom = safe(() => {
      throw new Error('safe-test repeating failure')
    })
    expect(() => {
      boom()
      boom()
      boom()
    }).not.toThrow()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toBe('[tack]')
    expect((warn.mock.calls[0][1] as Error).message).toBe('safe-test repeating failure')
    safe(() => {
      throw new Error('safe-test another failure')
    })()
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('handles a rejected promise from the callback', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rejections: unknown[] = []
    const onRejection = (event: PromiseRejectionEvent) => rejections.push(event.reason)
    window.addEventListener('unhandledrejection', onRejection)
    safe(async () => {
      throw new Error('safe-test async failure')
    })()
    await flush()
    await flush()
    window.removeEventListener('unhandledrejection', onRejection)
    expect(rejections).toEqual([])
    expect(warn).toHaveBeenCalledWith(
      '[tack]',
      expect.objectContaining({
        message: 'safe-test async failure',
      }),
    )
  })

  it('passes arguments through', () => {
    const seenArgs: unknown[] = []
    safe((a: number, b: string) => seenArgs.push(a, b))(1, 'x')
    expect(seenArgs).toEqual([1, 'x'])
  })
})

describe('report', () => {
  it('stops logging after 50 different messages', async () => {
    vi.resetModules()
    const fresh = await import('../src/sync')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (let i = 0; i < 60; i++) fresh.report(new Error(`cap-test ${i}`))
    fresh.report(new Error('cap-test 0'))
    expect(warn).toHaveBeenCalledTimes(fresh.MAX_LOGGED)
    expect(fresh.MAX_LOGGED).toBe(50)
  })
})

describe('createTeardown', () => {
  it('runs every registered step once, even when one throws', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const order: string[] = []
    const teardown = createTeardown()
    teardown.add(() => order.push('a'))
    teardown.add(() => {
      throw new Error('teardown-test failure')
    })
    teardown.add(() => order.push('c'))
    teardown.run()
    teardown.run()
    expect(order).toEqual(['c', 'a'])
    teardown.add(() => order.push('late'))
    expect(order).toEqual(['c', 'a', 'late'])
  })
})
