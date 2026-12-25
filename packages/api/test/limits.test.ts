import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createToken } from '../src/services/tokens'
import { call, rpc, seedProject, signIn } from './helpers'

const send = (path: string, token: string, body: string) =>
  call(path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'CF-Connecting-IP': crypto.randomUUID(),
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body,
  })

const listTools = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }

afterEach(() => vi.restoreAllMocks())

describe('limits for tokens', () => {
  it('refuses a batch, and still answers one call', async () => {
    const { token } = await createToken(env, 'space-batch', 'Guest')
    const batch = await send('/mcp', token, JSON.stringify([listTools, listTools]))
    expect(batch.status).toBe(400)
    expect(await batch.json()).toEqual({ error: 'invalid_input' })
    expect((await send('/mcp', token, JSON.stringify(listTools))).status).toBe(200)
  })

  it('refuses a large body', async () => {
    const { token } = await createToken(env, 'space-large', 'Guest')
    const body = JSON.stringify({ ...listTools, params: { pad: 'x'.repeat(65 * 1024) } })
    for (const path of ['/mcp', '/admin/projects']) {
      const res = await send(path, token, body)
      expect(res.status).toBe(413)
      expect(await res.json()).toEqual({ error: 'payload_too_large' })
    }
  })

  it('limits an invited space across its tokens and addresses, and no other space', async () => {
    const limit = vi
      .spyOn(env.SPACE_LIMITER, 'limit')
      .mockImplementation(async ({ key }) => ({ success: key !== 'space-busy' }))
    const busy = await createToken(env, 'space-busy', 'Busy')
    const calm = await createToken(env, 'space-calm', 'Calm')
    const host = await createToken(env, 'default', 'Host')
    expect((await send('/mcp', busy.token, JSON.stringify(listTools))).status).toBe(429)
    expect((await rpc(calm.token, 'tools/list')).status).toBe(200)
    expect((await rpc(host.token, 'tools/list')).status).toBe(200)
    expect(limit.mock.calls.map(([{ key }]) => key)).toEqual(['space-busy', 'space-calm'])
  })
})

it('counts a person’s writes apart in each space', async () => {
  const origin = 'https://proto.pages.dev'
  const email = 'both@example.com'
  const mine = await seedProject({ allowedOrigins: [origin] })
  const theirs = await seedProject({ allowedOrigins: [origin], workspaceId: 'space-guest' })
  const here = await signIn(mine, { email })
  const there = await signIn(theirs, { email })
  const post = (headers: Record<string, string>) =>
    call('/v1/threads', { method: 'POST', headers, body: '{}' })
  for (let i = 0; i < 30; i++) expect((await post(there.headers)).status).toBe(400)
  expect((await post(there.headers)).status).toBe(429)
  expect((await post(here.headers)).status).toBe(400)
})
