import type { Comment, ThreadDetail, ThreadSummary } from '@tack/shared'
import { ThreadDetail as DetailShape, ThreadSummary as SummaryShape } from '@tack/shared'
import { beforeEach, describe, expect, test } from 'vitest'
import { buildSamples } from '../src/demo/samples'
import { createStore } from '../src/demo/store'

const PAGE = 'https://tack.example/'
const NOW = 1_700_000_000_000

const newThread = {
  pageUrl: `${PAGE}?a=1`,
  anchor: { selector: '#intro', text: '', index: 0, offsetX: 10, offsetY: 20 },
  element: { text: 'Hi', values: {}, markup: '<p>Hi</p>' },
  viewport: { width: 390, height: 800 },
  theme: 'light',
  body: ' Hello ',
}

let answer: ReturnType<typeof createStore>

const send = <T>(method: string, path: string, body?: unknown) => {
  const res = answer(method, path, body === undefined ? undefined : JSON.stringify(body))
  return { status: res.status, body: res.body as T }
}
const list = (status = 'all') =>
  send<{ threads: ThreadSummary[] }>('GET', `/threads?status=${status}`).body.threads
const create = () => send<ThreadDetail>('POST', '/threads', newThread).body

beforeEach(() => {
  document.body.innerHTML = '<p id="intro">Hi</p><button id="join">Join</button>'
  const samples = buildSamples(
    {
      agents: ['Claude, for Mira'],
      samples: [
        { on: '#intro', at: [70, 60], by: 'Mira', text: 'Shorter?', reactions: { '👍': ['Theo'] } },
        {
          on: '#join',
          by: 'Mira',
          text: 'Contrast',
          ago: 60,
          replies: [{ by: 'Claude, for Mira', text: 'Done', ago: 30 }],
          resolved: { by: 'Claude, for Mira', ago: 30 },
        },
        { on: '#gone', by: 'Theo', text: 'Skipped' },
        { on: '::nope', by: 'Theo', text: 'Skipped' },
      ],
    },
    PAGE,
    NOW,
  )
  answer = createStore(samples)
})

describe('samples', () => {
  test('match what the server sends, and skip elements that are not there', () => {
    const threads = list()
    expect(threads.map((t) => t.id)).toEqual(['sample-1', 'sample-2'])
    for (const thread of threads) {
      SummaryShape.parse(thread)
      DetailShape.parse(send('GET', `/threads/${thread.id}`).body)
    }
    expect(threads[0].anchor).toMatchObject({ selector: '#intro', offsetX: 70, offsetY: 60 })
    expect(threads[1]).toMatchObject({
      status: 'resolved',
      resolvedAt: NOW - 30 * 60_000,
      resolvedBy: { isAgent: true },
      commentCount: 2,
    })
  })

  test('shows a photo for the people who have one', () => {
    const samples = [
      { on: '#intro', by: 'Mira', text: 'Hi', replies: [{ by: 'Theo', text: 'Hello' }] },
    ]
    const [thread] = buildSamples({ samples, pictures: { Mira: '/mira.webp' } }, PAGE, NOW)
    expect(thread.comments.map(({ author }) => author.picture)).toEqual(['/mira.webp', null])
  })

  test('odd settings give no samples instead of an error', () => {
    expect(buildSamples({}, PAGE, NOW)).toEqual([])
    expect(buildSamples({ samples: 'x' as never }, PAGE, NOW)).toEqual([])
    expect(buildSamples({ samples: [null as never] }, PAGE, NOW)).toEqual([])
  })
})

describe('store', () => {
  test('the visitor is signed in as You', () => {
    expect(send('GET', '/boot').body).toMatchObject({ me: { name: 'You', isOwner: false } })
  })

  test('a new thread is listed first, and its shape is right', () => {
    const thread = DetailShape.parse(create())
    expect(thread).toMatchObject({ size: 'phone', commentCount: 1, createdBy: { name: 'You' } })
    expect(thread.comments[0]).toMatchObject({ body: 'Hello', mine: true })
    expect(list()[0]).toMatchObject({ id: thread.id, latestComment: { body: 'Hello' } })
    expect(list()[0].element).not.toHaveProperty('markup')
  })

  test('reply, edit and delete', () => {
    const reply = send<Comment>('POST', '/threads/sample-1/comments', { body: 'Yes' }).body
    expect(list()[0]).toMatchObject({ id: 'sample-1', commentCount: 2 })
    const edited = send<Comment>('PATCH', `/comments/${reply.id}`, { body: 'No' }).body
    expect(edited.body).toBe('No')
    expect(edited.editedAt).not.toBeNull()
    expect(send('DELETE', `/comments/${reply.id}`).status).toBe(204)
    expect(send<ThreadDetail>('GET', '/threads/sample-1').body.commentCount).toBe(1)
  })

  test('deleting the only comment takes the thread with it', () => {
    const thread = create()
    send('DELETE', `/comments/${thread.comments[0].id}`)
    expect(send('GET', `/threads/${thread.id}`).status).toBe(404)
    const other = create()
    expect(send('DELETE', `/threads/${other.id}`).status).toBe(204)
    expect(list()).toHaveLength(2)
  })

  test("other people's words cannot be changed", () => {
    for (const [method, path] of [
      ['PATCH', '/comments/sample-1-1'],
      ['DELETE', '/comments/sample-1-1'],
      ['DELETE', '/threads/sample-1'],
    ]) {
      expect(send(method, path, { body: 'x' })).toEqual({
        status: 403,
        body: { error: 'not_yours' },
      })
    }
  })

  test('resolve and reopen refuse to run twice', () => {
    expect(send('POST', '/threads/sample-1/resolve', {}).body).toMatchObject({
      status: 'resolved',
      resolvedBy: { name: 'You' },
    })
    expect(send('POST', '/threads/sample-1/resolve', {}).body).toEqual({
      error: 'already_resolved',
    })
    expect(list('resolved')).toHaveLength(2)
    expect(send('POST', '/threads/sample-1/reopen', {}).body).toMatchObject({
      status: 'open',
      resolvedBy: null,
      resolvedAt: null,
    })
    expect(send('POST', '/threads/sample-1/reopen', {}).status).toBe(409)
  })

  test('reactions add to the names already there', () => {
    const path = '/comments/sample-1-1/reactions'
    const thumb = { emoji: '👍' }
    expect(send<Comment>('PUT', path, thumb).body.reactions).toEqual([
      { emoji: '👍', count: 2, mine: true, names: ['Theo', 'You'] },
    ])
    expect(send<Comment>('DELETE', path, thumb).body.reactions).toEqual([
      { emoji: '👍', count: 1, mine: false, names: ['Theo'] },
    ])
  })

  test('a pin moves, and a late spot for its old place is refused', () => {
    const was = { selector: '#intro', offsetX: 70, offsetY: 60 }
    const spot = { x: 0.5, y: 10 }
    expect(send('PATCH', '/threads/sample-1/position', { spot, was }).status).toBe(204)
    expect(list()[0].anchor.spot).toEqual(spot)
    const { body: _body, theme: _theme, ...place } = newThread
    const anchor = { ...place.anchor, selector: '#join', spot }
    const moved = send('PATCH', '/threads/sample-1/position', { ...place, anchor })
    expect(moved.body).toMatchObject({ anchor: { selector: '#join' }, size: 'phone' })
    expect(send('PATCH', '/threads/sample-1/position', { spot, was }).status).toBe(409)
  })

  test('unknown and broken requests get an error answer', () => {
    expect(send('GET', '/blocks').status).toBe(404)
    expect(send('GET', '/threads/none').status).toBe(404)
    expect(send('POST', '/threads/sample-1/comments', { body: '  ' }).status).toBe(400)
    expect(send('POST', '/threads', { body: 'Hi' }).status).toBe(400)
    expect(answer('POST', '/threads', '{').status).toBe(500)
  })
})
