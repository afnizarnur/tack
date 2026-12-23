import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError, createApi } from '../src/api'

const config = { apiBase: 'https://s.dev', projectKey: 'pk_1', deployVersion: null, shortcut: true }
const fetchMock = vi.fn()
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

function make() {
  return createApi(config, 'rev', 'dev-uuid')
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('api client', () => {
  test('sends the identity headers and no cookies', async () => {
    fetchMock.mockResolvedValueOnce(json({ threads: [] }))
    await make().listThreads('all')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://s.dev/v1/threads?status=all&limit=500',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Tack-Key': 'pk_1',
          'X-Tack-Review': 'rev',
          'X-Tack-Device': 'dev-uuid',
        }),
        credentials: 'omit',
      }),
    )
    const headers = fetchMock.mock.calls[0][1].headers
    expect(headers['Content-Type']).toBeUndefined()
  })

  test('sends the session only while there is one', async () => {
    let key: string | null = null
    const api = createApi(config, 'rev', 'dev-uuid', () => key)
    fetchMock.mockImplementation(async () => json({ threads: [] }))
    await api.listThreads('all')
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('X-Tack-Session-Key')
    key = 'ts_1'
    await api.listThreads('all')
    expect(fetchMock.mock.calls[1][1].headers['X-Tack-Session-Key']).toBe('ts_1')
  })

  test('listThreads unwraps the threads array', async () => {
    fetchMock.mockResolvedValueOnce(json({ threads: [{ id: 't1' }] }))
    await expect(make().listThreads('open')).resolves.toEqual([{ id: 't1' }])
  })

  test('an error body becomes ApiError with its code and status', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'review_code_required' }, 401))
    const err = await make()
      .boot()
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 401, code: 'review_code_required' })
  })

  test('a failed fetch is a network ApiError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('failed'))
    const err = await make()
      .boot()
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 0, code: 'network' })
  })

  test('a non-json 500 is bad_response with the status', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 500 }))
    await expect(make().boot()).rejects.toMatchObject({ status: 500, code: 'bad_response' })
  })

  test('a non-2xx json without error is bad_response', async () => {
    fetchMock.mockResolvedValueOnce(json({ nope: 1 }, 502))
    await expect(make().boot()).rejects.toMatchObject({ status: 502, code: 'bad_response' })
  })

  test('a 2xx that is not json is bad_response', async () => {
    fetchMock.mockResolvedValueOnce(new Response('hello', { status: 200 }))
    await expect(make().boot()).rejects.toMatchObject({ status: 200, code: 'bad_response' })
  })

  test('a 204 resolves to undefined', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(make().deleteComment('c1')).resolves.toBeUndefined()
  })

  test('encodes ids in paths', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'a/b' }))
    await make().getThread('a/b ?')
    expect(fetchMock.mock.calls[0][0]).toBe('https://s.dev/v1/threads/a%2Fb%20%3F')
  })

  const input = { kind: 'copy', body: 'hi' } as never
  const table: [
    string,
    (a: ReturnType<typeof make>) => Promise<unknown>,
    string,
    string,
    unknown,
  ][] = [
    ['boot', (a) => a.boot(), 'GET', '/v1/boot', undefined],
    [
      'startSession',
      (a) => a.startSession({ code: 'c', secret: 's' }),
      'POST',
      '/v1/session',
      { code: 'c', secret: 's' },
    ],
    ['endSession', (a) => a.endSession(), 'DELETE', '/v1/session', undefined],
    ['getThread', (a) => a.getThread('t1'), 'GET', '/v1/threads/t1', undefined],
    ['createThread', (a) => a.createThread(input), 'POST', '/v1/threads', input],
    ['reply', (a) => a.reply('t1', 'yo'), 'POST', '/v1/threads/t1/comments', { body: 'yo' }],
    ['editComment', (a) => a.editComment('c1', 'new'), 'PATCH', '/v1/comments/c1', { body: 'new' }],
    ['deleteComment', (a) => a.deleteComment('c1'), 'DELETE', '/v1/comments/c1', undefined],
    ['deleteThread', (a) => a.deleteThread('t1'), 'DELETE', '/v1/threads/t1', undefined],
    ['resolve', (a) => a.resolve('t1'), 'POST', '/v1/threads/t1/resolve', {}],
    ['reopen', (a) => a.reopen('t1'), 'POST', '/v1/threads/t1/reopen', {}],
    [
      'react on',
      (a) => a.react('c1', '👍', true),
      'PUT',
      '/v1/comments/c1/reactions',
      { emoji: '👍' },
    ],
    [
      'react off',
      (a) => a.react('c1', '👍', false),
      'DELETE',
      '/v1/comments/c1/reactions',
      { emoji: '👍' },
    ],
  ]

  test.each(table)('%s hits the right route', async (_name, call, method, path, body) => {
    fetchMock.mockResolvedValueOnce(
      method === 'DELETE' && body === undefined ? new Response(null, { status: 204 }) : json({}),
    )
    await call(make())
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`https://s.dev${path}`)
    expect(init.method).toBe(method)
    expect(init.credentials).toBe('omit')
    if (body === undefined) {
      expect(init.body).toBeUndefined()
      expect(init.headers['Content-Type']).toBeUndefined()
    } else {
      expect(JSON.parse(init.body)).toEqual(body)
      expect(init.headers['Content-Type']).toBe('application/json')
    }
  })
})

describe('request timeout', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test('a fetch that never resolves rejects as network after 15 seconds', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined
      return new Promise(() => {})
    })
    const result = make()
      .boot()
      .catch((e) => e)
    await vi.advanceTimersByTimeAsync(14_999)
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const err = await result
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 0, code: 'network' })
    expect(signal?.aborted).toBe(true)
  })

  test('a request that settles in time leaves no timer behind', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(json({ threads: [] }))
    await expect(make().listThreads('all')).resolves.toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    fetchMock.mockRejectedValueOnce(new TypeError('failed'))
    await make()
      .boot()
      .catch(() => {})
    expect(vi.getTimerCount()).toBe(0)
  })

  test('a body that never finishes also times out', async () => {
    vi.useFakeTimers()
    const stalled = new Response(new ReadableStream({ start() {} }), { status: 200 })
    fetchMock.mockResolvedValueOnce(stalled)
    const result = make()
      .boot()
      .catch((e) => e)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(await result).toMatchObject({ status: 0, code: 'network' })
  })
})
