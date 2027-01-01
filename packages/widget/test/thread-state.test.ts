import type { Comment, MoveThreadInput, ThreadDetail } from '@tack/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api'
import { createState, type ThreadApi, toSummary } from '../src/state'
import { seen } from '../src/storage'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

const ann = { id: 'a1', name: 'Ann', isAgent: false, picture: null, signedIn: false, guest: false }
const ben = { id: 'b1', name: 'Ben', isAgent: false, picture: null, signedIn: false, guest: false }

const me = { id: 'b1', name: 'Ben', picture: null, isOwner: false, isBlocked: false, guest: false }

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

function detail(overrides: Partial<ThreadDetail> = {}): ThreadDetail {
  return {
    id: 't1',
    pagePath: '/',
    pageUrl: 'http://localhost:3000/',
    anchor: { selector: 'h1', text: '', index: 0, offsetX: 50, offsetY: 50 },
    element: { text: '', values: {}, markup: '' },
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
    comments: [comment()],
    events: [{ id: 'e1', type: 'created', actor: ann, createdAt: 10 }],
    ...overrides,
  }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup(overrides: Partial<Record<keyof ThreadApi, ReturnType<typeof vi.fn>>> = {}) {
  const threads: Record<string, ThreadDetail> = { t1: detail(), t2: detail({ id: 't2' }) }
  const api = {
    getThread: vi.fn(async (id: string) => {
      const found = threads[id]
      if (!found) throw new ApiError(404, 'not_found')
      return found
    }),
    reply: vi.fn(async (_id: string, body: string) =>
      comment({ id: 'c2', author: ben, body, createdAt: 50, mine: true }),
    ),
    editComment: vi.fn(),
    deleteComment: vi.fn(),
    deleteThread: vi.fn(async () => undefined),
    resolve: vi.fn(async () =>
      detail({ status: 'resolved', resolvedBy: ben, resolvedAt: 60, lastActivityAt: 60 }),
    ),
    reopen: vi.fn(),
    react: vi.fn(),
    refreshSpot: vi.fn(),
    move: vi.fn(),
    createThread: vi.fn(),
    ...overrides,
  }
  const state = createState()
  state.attach(api as unknown as ThreadApi, null, 'pk_test')
  state.me.value = me
  state.threads.value = [toSummary(threads.t1), toSummary(threads.t2)]
  return { state, api, threads }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('opening and closing', () => {
  it('opens a thread, loads it and marks it seen', async () => {
    const { state, api } = setup()
    state.pinClick(['t1'])
    expect(state.openThreadId.value).toBe('t1')
    await flush()
    expect(api.getThread).toHaveBeenCalledWith('t1')
    expect(state.openDetail.value?.comments).toHaveLength(1)
    expect(seen('pk_test')).toEqual({ t1: 10 })
  })

  it('marks the open thread as unread, closes it, and reads it again on the next open', async () => {
    const { state } = setup()
    state.pinClick(['t1'])
    await flush()
    state.markUnread()
    expect(state.openThreadId.value).toBeNull()
    expect(state.focusRequest.value).toEqual({ kind: 'pin', id: 't1' })
    expect(seen('pk_test')).toEqual({ t1: 0 })
    expect(state.seenMap.value).toEqual({ t1: 0 })
    state.pinClick(['t1'])
    await flush()
    expect(seen('pk_test')).toEqual({ t1: 10 })
  })

  it('closes the whole card when a thread from a group is marked as unread', async () => {
    const { state } = setup()
    state.pinClick(['t1', 't2'])
    state.open('t1')
    await flush()
    state.markUnread()
    expect(state.openThreadId.value).toBeNull()
    expect(state.openCluster.value).toBeNull()
    expect(seen('pk_test').t1).toBe(0)
  })

  it('closes on a second click of the same pin and returns focus to it', async () => {
    const { state } = setup()
    state.pinClick(['t1'])
    await flush()
    state.pinClick(['t1'])
    expect(state.openThreadId.value).toBeNull()
    expect(state.openDetail.value).toBeNull()
    expect(state.focusRequest.value).toEqual({ kind: 'pin', id: 't1' })
  })

  it('switches threads and ignores a late load for the first', async () => {
    const slow = deferred<ThreadDetail>()
    const { state, api } = setup()
    api.getThread.mockImplementationOnce(() => slow.promise)
    state.pinClick(['t1'])
    state.pinClick(['t2'])
    await flush()
    slow.resolve(detail({ comments: [comment({ body: 'late' })] }))
    await flush()
    expect(state.openThreadId.value).toBe('t2')
    expect(state.openDetail.value?.id).toBe('t2')
  })

  it('lists a cluster, opens one thread and goes back', async () => {
    const { state } = setup()
    state.pinClick(['t1', 't2'])
    expect(state.openCluster.value).toEqual(['t1', 't2'])
    expect(state.openThreadId.value).toBeNull()
    await flush()
    expect(Object.keys(state.listDetails.value).sort()).toEqual(['t1', 't2'])
    state.open('t2')
    expect(state.openCluster.value).toEqual(['t1', 't2'])
    expect(state.openDetail.value?.id).toBe('t2')
    state.back()
    expect(state.openThreadId.value).toBeNull()
    expect(state.openCluster.value).toEqual(['t1', 't2'])
    state.pinClick(['t2', 't1'])
    expect(state.openCluster.value).toBeNull()
  })

  it('closes when comment mode starts', async () => {
    const { state } = setup()
    state.pinClick(['t1'])
    state.toggleMode()
    expect(state.mode.value).toBe('comment')
    expect(state.openThreadId.value).toBeNull()
  })

  it('removes a thread that was deleted elsewhere and closes the card', async () => {
    const { state, threads } = setup()
    delete threads.t1
    state.pinClick(['t1'])
    await flush()
    expect(state.openThreadId.value).toBeNull()
    expect(state.threads.value.map((t) => t.id)).toEqual(['t2'])
    expect(state.threadError.value).toBeNull()
  })
})

describe('actions', () => {
  it('maps every card action failure through saveErrorText', async () => {
    const refused = () =>
      vi.fn(async () => {
        throw new ApiError(429, 'rate_limited')
      })
    const { state } = setup({
      reply: refused(),
      editComment: refused(),
      deleteComment: refused(),
      deleteThread: refused(),
      resolve: refused(),
      reopen: refused(),
    })
    state.pinClick(['t1'])
    await flush()
    const runs = [
      () => state.reply('Agree'),
      () => state.editComment('c1', 'Changed'),
      () => state.deleteComment('c1'),
      () => state.deleteThread(),
      () => state.resolve(),
      () => state.reopen(),
    ]
    for (const run of runs) {
      expect(await run()).toBe(false)
      expect(state.threadError.value).toBe('Too many changes at once. Try again in a minute.')
    }
  })

  it('replies and updates the summary', async () => {
    const { state, api } = setup()
    state.pinClick(['t1'])
    await flush()
    expect(await state.reply('  Agree ')).toBe(true)
    expect(api.reply).toHaveBeenCalledWith('t1', 'Agree')
    expect(state.openDetail.value?.comments.map((c) => c.body)).toEqual(['First', 'Agree'])
    expect(state.openDetail.value?.events.map((e) => e.type)).toEqual(['created', 'replied'])
    expect(state.threads.value[0]).toMatchObject({ commentCount: 2, lastActivityAt: 50 })
    expect(state.threads.value[0].latestComment).toMatchObject({ author: ben, createdAt: 50 })
    expect(seen('pk_test').t1).toBe(50)
  })

  it('shows the error line when a reply fails', async () => {
    const { state } = setup({
      reply: vi.fn(async () => {
        throw new ApiError(0, 'network')
      }),
    })
    state.pinClick(['t1'])
    await flush()
    expect(await state.reply('Agree')).toBe(false)
    expect(state.threadError.value).toBe("Couldn't save. Try again.")
    expect(state.threadBusy.value).toBe(false)
    expect(state.openThreadId.value).toBe('t1')
  })

  it('runs one action at a time', async () => {
    const slow = deferred<Comment>()
    const { state, api } = setup()
    api.reply.mockImplementationOnce(() => slow.promise)
    state.pinClick(['t1'])
    await flush()
    const first = state.reply('One')
    expect(await state.reply('Two')).toBe(false)
    expect(await state.resolve()).toBe(false)
    slow.resolve(comment({ id: 'c2', author: ben, body: 'One', createdAt: 40 }))
    expect(await first).toBe(true)
    expect(api.reply).toHaveBeenCalledTimes(1)
    expect(api.resolve).not.toHaveBeenCalled()
  })

  it('ignores a late reply result once the card moved to another thread', async () => {
    const slow = deferred<Comment>()
    const { state, api } = setup()
    api.reply.mockImplementationOnce(() => slow.promise)
    state.pinClick(['t1'])
    await flush()
    const pending = state.reply('One')
    state.pinClick(['t2'])
    await flush()
    slow.resolve(comment({ id: 'c2', author: ben, body: 'One', createdAt: 40 }))
    await pending
    expect(state.openDetail.value?.id).toBe('t2')
    expect(state.openDetail.value?.comments).toHaveLength(1)
    expect(state.threads.value.find((t) => t.id === 't1')?.commentCount).toBe(2)
  })

  it('keeps a thread unread when a reply finishes after it was marked', async () => {
    const slow = deferred<Comment>()
    const { state, api } = setup()
    api.reply.mockImplementationOnce(() => slow.promise)
    state.pinClick(['t1'])
    await flush()
    const pending = state.reply('One')
    state.markUnread()
    slow.resolve(comment({ id: 'c2', author: ben, body: 'One', createdAt: 40 }))
    expect(await pending).toBe(true)
    expect(seen('pk_test').t1).toBe(0)
    expect(state.seenMap.value.t1).toBe(0)
  })

  it('resolving closes the card and marks the summary resolved', async () => {
    const { state, api } = setup()
    state.pinClick(['t1'])
    await flush()
    expect(await state.resolve()).toBe(true)
    expect(api.resolve).toHaveBeenCalledWith('t1')
    expect(state.openThreadId.value).toBeNull()
    expect(state.threads.value[0]).toMatchObject({ status: 'resolved', resolvedBy: ben })
    expect(seen('pk_test').t1).toBe(60)
  })

  it('a 409 on resolve refetches and shows the real state', async () => {
    const { state, threads } = setup({
      resolve: vi.fn(async () => {
        throw new ApiError(409, 'already_resolved')
      }),
    })
    state.pinClick(['t1'])
    await flush()
    threads.t1 = detail({ status: 'resolved', resolvedBy: ann })
    expect(await state.resolve()).toBe(false)
    expect(state.openThreadId.value).toBe('t1')
    expect(state.openDetail.value?.status).toBe('resolved')
    expect(state.threads.value[0].status).toBe('resolved')
    expect(state.threadError.value).toBeNull()
  })

  it('a 404 on reply closes the card and removes the thread', async () => {
    const { state, threads } = setup({
      reply: vi.fn(async () => {
        throw new ApiError(404, 'not_found')
      }),
    })
    state.pinClick(['t1'])
    await flush()
    delete threads.t1
    expect(await state.reply('Agree')).toBe(false)
    expect(state.openThreadId.value).toBeNull()
    expect(state.threads.value.map((t) => t.id)).toEqual(['t2'])
    expect(state.threadError.value).toBeNull()
  })

  it('deleting a thread removes it and closes the card', async () => {
    const { state, api } = setup()
    state.pinClick(['t1'])
    await flush()
    expect(await state.deleteThread()).toBe(true)
    expect(api.deleteThread).toHaveBeenCalledWith('t1')
    expect(state.openThreadId.value).toBeNull()
    expect(state.threads.value.map((t) => t.id)).toEqual(['t2'])
  })
})

describe('reactions', () => {
  const thumbs = (count: number, mine: boolean, names: string[]) => ({
    emoji: '👍' as const,
    count,
    mine,
    names,
  })

  it('shows the change at once and keeps the server result', async () => {
    const slow = deferred<Comment>()
    const { state, api } = setup({ react: vi.fn(() => slow.promise) })
    state.pinClick(['t1'])
    await flush()
    const pending = state.react('c1', '👍')
    expect(state.openDetail.value?.comments[0].reactions).toEqual([thumbs(1, true, ['Ben'])])
    expect(await state.react('c1', '👍')).toBe(false)
    expect(api.react).toHaveBeenCalledTimes(1)
    expect(api.react).toHaveBeenCalledWith('c1', '👍', true)
    slow.resolve(comment({ reactions: [thumbs(2, true, ['Ann', 'Ben'])] }))
    expect(await pending).toBe(true)
    expect(state.openDetail.value?.comments[0].reactions).toEqual([thumbs(2, true, ['Ann', 'Ben'])])
  })

  it('names the address when a reaction is refused for its origin', async () => {
    const { state } = setup({
      react: vi.fn(async () => {
        throw new ApiError(403, 'origin_not_allowed')
      }),
    })
    state.pinClick(['t1'])
    await flush()
    expect(await state.react('c1', '👍')).toBe(false)
    expect(state.threadError.value).toContain(`add ${location.origin} to the project`)
  })

  it('rolls back and shows the error line when the request fails', async () => {
    const { state } = setup({
      react: vi.fn(async () => {
        throw new ApiError(500, 'internal_error')
      }),
    })
    state.pinClick(['t1'])
    await flush()
    expect(await state.react('c1', '👍')).toBe(false)
    expect(state.openDetail.value?.comments[0].reactions).toEqual([])
    expect(state.threadError.value).toBe("Couldn't save. Try again.")
  })

  it('takes a reaction back', async () => {
    const { state, api, threads } = setup({
      react: vi.fn(async () => comment({ reactions: [] })),
    })
    threads.t1 = detail({ comments: [comment({ reactions: [thumbs(1, true, ['Ben'])] })] })
    state.pinClick(['t1'])
    await flush()
    expect(await state.react('c1', '👍')).toBe(true)
    expect(api.react).toHaveBeenCalledWith('c1', '👍', false)
    expect(state.openDetail.value?.comments[0].reactions).toEqual([])
  })
})

describe('drafts in state', () => {
  it('keeps a reply across close and switching threads', async () => {
    const { state } = setup()
    state.pinClick(['t1'])
    state.setReply('t1', 'Half written')
    state.pinClick(['t1'])
    state.pinClick(['t2'])
    state.toggleMode()
    expect(state.drafts.value.t1.reply).toBe('Half written')
    expect(state.drafts.value.t2).toBeUndefined()
  })

  it('clears the sent reply but keeps text typed during the request', async () => {
    const slow = deferred<Comment>()
    const { state, api } = setup()
    api.reply.mockImplementationOnce(() => slow.promise)
    state.pinClick(['t1'])
    await flush()
    state.setReply('t1', 'First')
    const sending = state.reply('First')
    state.setReply('t1', 'First, and more')
    slow.resolve(comment({ id: 'c2', author: ben, body: 'First', createdAt: 40 }))
    expect(await sending).toBe(true)
    expect(state.drafts.value.t1.reply).toBe('First, and more')
    state.setReply('t1', 'Second')
    expect(await state.reply('Second')).toBe(true)
    expect(state.drafts.value.t1).toBeUndefined()
  })

  it('keeps the reply after a failed send and after resolving', async () => {
    const { state, api } = setup()
    api.reply.mockRejectedValueOnce(new ApiError(0, 'network'))
    state.pinClick(['t1'])
    await flush()
    state.setReply('t1', 'Keep me')
    expect(await state.reply('Keep me')).toBe(false)
    expect(await state.resolve()).toBe(true)
    expect(state.drafts.value.t1.reply).toBe('Keep me')
  })

  it('drops an edit whose comment disappeared', async () => {
    const { state, threads, api } = setup()
    state.pinClick(['t1'])
    await flush()
    state.setEditing('t1', { commentId: 'c1', text: 'Edited' })
    threads.t1 = detail({ comments: [comment({ id: 'c5' })] })
    api.deleteComment.mockResolvedValueOnce(undefined)
    expect(await state.deleteComment('c1')).toBe(true)
    expect(state.drafts.value.t1).toBeUndefined()
  })

  it('forgets the drafts of a thread that is gone', async () => {
    const { state, threads } = setup()
    state.setReply('t1', 'Hello')
    delete threads.t1
    state.pinClick(['t1'])
    await flush()
    expect(state.drafts.value.t1).toBeUndefined()
  })
})

describe('deleting the last comment', () => {
  it('removes the thread, closes the card and focuses the launcher', async () => {
    const { state, threads, api } = setup()
    state.pinClick(['t1'])
    await flush()
    api.deleteComment.mockImplementationOnce(async () => {
      delete threads.t1
    })
    expect(await state.deleteComment('c1')).toBe(true)
    expect(state.openThreadId.value).toBeNull()
    expect(state.threads.value.map((t) => t.id)).toEqual(['t2'])
    expect(state.focusRequest.value).toEqual({ kind: 'launcher' })
  })
})

describe('cluster list failures', () => {
  it('fills a row whose fetch returns after the cluster was closed and reopened', async () => {
    const { state, api, threads } = setup()
    const slow = deferred<ThreadDetail>()
    api.getThread.mockImplementation(async (id: string) =>
      id === 't1' ? slow.promise : threads[id],
    )
    state.pinClick(['t1', 't2'])
    await flush()
    state.close()
    state.pinClick(['t1', 't2'])
    await flush()
    expect(api.getThread.mock.calls.filter(([id]) => id === 't1')).toHaveLength(1)
    expect(state.listDetails.value.t1).toBeUndefined()
    slow.resolve(threads.t1)
    await flush()
    expect(state.listDetails.value.t1).toBe(threads.t1)
  })

  it('shows Retry for a row whose fetch fails after the cluster was closed and reopened', async () => {
    const { state, api, threads } = setup()
    const slow = deferred<ThreadDetail>()
    api.getThread.mockImplementation(async (id: string) =>
      id === 't1' ? slow.promise : threads[id],
    )
    state.pinClick(['t1', 't2'])
    await flush()
    state.close()
    state.pinClick(['t1', 't2'])
    slow.reject(new ApiError(0, 'network'))
    await flush()
    expect(state.listFailed.value).toEqual(['t1'])
  })

  it('fetches the rows that have no detail when going back to the cluster', async () => {
    const { state, api, threads } = setup()
    const slow = deferred<ThreadDetail>()
    api.getThread.mockImplementation(async (id: string) =>
      id === 't1' ? slow.promise : threads[id],
    )
    state.pinClick(['t1', 't2'])
    await flush()
    state.open('t2')
    await flush()
    slow.reject(new ApiError(0, 'network'))
    await flush()
    expect(state.listDetails.value.t1).toBeUndefined()
    api.getThread.mockImplementation(async (id: string) => threads[id])
    state.back()
    await flush()
    expect(state.listDetails.value.t1).toBe(threads.t1)
  })

  it('marks a row that failed to load and retries it', async () => {
    const { state, api } = setup()
    api.getThread.mockRejectedValueOnce(new ApiError(0, 'network'))
    state.pinClick(['t1', 't2'])
    await flush()
    expect(state.listFailed.value).toEqual(['t1'])
    expect(Object.keys(state.listDetails.value)).toEqual(['t2'])
    state.retryListItem('t1')
    expect(state.listFailed.value).toEqual([])
    await flush()
    expect(Object.keys(state.listDetails.value).sort()).toEqual(['t1', 't2'])
  })
})

describe('refreshing a saved spot', () => {
  it('saves where the pin is now and remembers it', async () => {
    const refreshSpot = vi.fn(async () => undefined)
    const { state } = setup({ refreshSpot })
    await state.refreshSpot('t1', { x: 0.1, y: 80 })
    expect(refreshSpot).toHaveBeenCalledWith('t1', {
      spot: { x: 0.1, y: 80 },
      was: { selector: 'h1', offsetX: 50, offsetY: 50 },
    })
    expect(state.threads.value[0].anchor.spot).toEqual({ x: 0.1, y: 80 })
    expect(state.threads.value[0].lastActivityAt).toBe(10)
  })

  it('says nothing when it fails', async () => {
    const { state } = setup({
      refreshSpot: vi.fn(async () => {
        throw new ApiError(409, 'moved')
      }),
    })
    await state.refreshSpot('t1', { x: 0.1, y: 80 })
    expect(state.threads.value[0].anchor.spot).toBeUndefined()
    expect(state.error.value).toBeNull()
    expect(state.notice.value).toBeNull()
  })
})

describe('moving a pin', () => {
  function target() {
    document.body.innerHTML = '<p id="new-home">New home</p>'
    const el = document.getElementById('new-home') as Element
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 40 }) as DOMRect
    return el
  }

  it('moves at once, saves the new place and does not count as activity', async () => {
    const pending = deferred<ThreadDetail>()
    const move = vi.fn((_id: string, _input: MoveThreadInput) => pending.promise)
    const { state } = setup({ move })
    const saving = state.movePin('t1', target(), 25, 10)
    const [row] = state.threads.value
    expect(row.anchor).toMatchObject({ selector: '#new-home', offsetX: 25, offsetY: 25 })
    expect(row.element.text).toBe('New home')
    expect(row.lastActivityAt).toBe(10)
    expect(move.mock.calls[0]).toEqual([
      't1',
      {
        anchor: row.anchor,
        element: expect.objectContaining({ text: 'New home' }),
        pageUrl: location.href,
        viewport: { width: innerWidth, height: innerHeight },
      },
    ])
    pending.resolve(detail({ anchor: row.anchor }))
    expect(await saving).toBe(true)
    expect(state.threads.value[0].anchor).toEqual(row.anchor)
  })

  it('goes back and says so when the save fails', async () => {
    const move = vi.fn(async () => {
      throw new ApiError(429, 'rate_limited')
    })
    const { state } = setup({ move })
    const before = state.threads.value[0]
    expect(await state.movePin('t1', target(), 25, 10)).toBe(false)
    expect(state.threads.value[0]).toEqual(before)
    expect(state.notice.value).toBe('Too many changes at once. Try again in a minute.')
  })

  it('is not undone by a list that was fetched before the save finished', async () => {
    const pending = deferred<ThreadDetail>()
    const { state, threads } = setup({
      move: vi.fn(() => pending.promise),
      listThreads: vi.fn(async () => [toSummary(threads.t1), toSummary(threads.t2)]),
    })
    const saving = state.movePin('t1', target(), 25, 10)
    await state.refresh()
    expect(state.threads.value.find((t) => t.id === 't1')?.anchor.selector).toBe('#new-home')
    pending.resolve(detail({ anchor: state.threads.value[0].anchor }))
    await saving
  })

  it('keeps the last of two quick moves', async () => {
    const first = deferred<ThreadDetail>()
    const second = deferred<ThreadDetail>()
    const move = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { state } = setup({ move })
    const el = target()
    const a = state.movePin('t1', el, 10, 10)
    const b = state.movePin('t1', el, 90, 10)
    second.resolve(detail({ anchor: state.threads.value[0].anchor }))
    await b
    first.resolve(detail({ anchor: { ...state.threads.value[0].anchor, offsetX: 10 } }))
    await a
    expect(state.threads.value[0].anchor.offsetX).toBe(90)
  })

  it('stores a place on the empty page without an element', async () => {
    const move = vi.fn(async (_id: string, input: MoveThreadInput) =>
      detail({ anchor: input.anchor }),
    )
    const { state } = setup({ move })
    await state.movePin('t1', null, 40, 90)
    expect(state.threads.value[0].anchor).toMatchObject({ selector: '', text: '' })
    expect(state.threads.value[0].anchor.spot?.y).toBe(90)
  })
})

describe('what a slow answer may not undo', () => {
  function target() {
    document.body.innerHTML = '<p id="new-home">New home</p>'
    return document.getElementById('new-home') as Element
  }

  it('keeps a moved pin when the thread loads before the move is saved', async () => {
    const saving = deferred<ThreadDetail>()
    const { state } = setup({ move: vi.fn(() => saving.promise) })
    void state.movePin('t1', target(), 25, 10)
    state.open('t1')
    await flush()
    expect(state.openDetail.value?.id).toBe('t1')
    expect(state.threads.value.find((t) => t.id === 't1')?.anchor.selector).toBe('#new-home')
    expect(state.openDetail.value?.anchor.selector).toBe('#new-home')
  })

  it('keeps a moved pin when an older answer arrives after the move is saved', async () => {
    const loading = deferred<ThreadDetail>()
    const { state } = setup({
      getThread: vi.fn(() => loading.promise),
      move: vi.fn(async (_id: string, input: MoveThreadInput) => detail({ anchor: input.anchor })),
    })
    void state.movePin('t1', target(), 25, 10)
    state.open('t1')
    await flush()
    loading.resolve(detail())
    await flush()
    expect(state.threads.value.find((t) => t.id === 't1')?.anchor.selector).toBe('#new-home')
  })

  it('shows a reply that arrived just before mine', async () => {
    const mine = comment({ id: 'c3', author: ben, body: 'Mine', createdAt: 50, mine: true })
    const { state, threads } = setup({ reply: vi.fn(async () => mine) })
    state.open('t1')
    await flush()
    const theirs = comment({ id: 'c2', author: ann, body: 'Theirs', createdAt: 40 })
    threads.t1 = detail({
      commentCount: 3,
      lastActivityAt: 50,
      comments: [comment(), theirs, mine],
    })
    expect(await state.reply('Mine')).toBe(true)
    await flush()
    expect(state.openDetail.value?.comments.map((c) => c.id)).toEqual(['c1', 'c2', 'c3'])
  })

  it('says so when a reply fails after its thread was closed, and keeps the text', async () => {
    const sending = deferred<Comment>()
    const { state } = setup({ reply: vi.fn(() => sending.promise) })
    state.open('t1')
    await flush()
    state.setReply('t1', 'Do not lose me')
    const sent = state.reply('Do not lose me')
    state.pageClicked()
    expect(state.openThreadId.value).toBeNull()
    sending.reject(new ApiError(500, 'x'))
    expect(await sent).toBe(false)
    expect(state.notice.value).toBe("Couldn't save. Try again.")
    expect(state.drafts.value.t1?.reply).toBe('Do not lose me')
  })
})
