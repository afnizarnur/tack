import { env } from 'cloudflare:workers'
import { and, eq, isNull } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { invites, tokens, workspaces } from '../src/db/schema'
import {
  acceptInvite,
  createInvite,
  createTokenLink,
  pauseSpace,
  revokeInvite,
} from '../src/services/invites'
import { createToken } from '../src/services/tokens'
import { isOwner, signInUser } from '../src/services/users'
import { answerOf, call, headersFor, rpc, runTool, signIn, validInput } from './helpers'

const BASE = 'http://tack.test'
const ORIGIN = 'https://proto.pages.dev'
const ANA = { name: 'Ana', email: 'ana@example.com' }

let host: string
let inviteId: string
let space: string
let token: string

const open = (code: string) =>
  call(`/invite/${code}`, { headers: { 'CF-Connecting-IP': crypto.randomUUID() } })

const press = (code: string) =>
  call(`/invite/${code}`, {
    method: 'POST',
    headers: { 'CF-Connecting-IP': crypto.randomUUID(), Origin: BASE },
  })

const tokenIn = (html: string) => /tackspace_[A-Za-z0-9_-]{43}/.exec(html)?.[0] ?? ''
const codeIn = (link: string) => link.split('/').pop() ?? ''

const liveTokens = () =>
  db(env)
    .select()
    .from(tokens)
    .where(and(eq(tokens.workspaceId, space), isNull(tokens.revokedAt)))

const spaceCount = async () => (await db(env).select().from(workspaces)).length

const makeProject = async (name = 'Shop') =>
  answerOf(await runTool(token, 'create_project', { name, allowedOrigins: [ORIGIN] }))

beforeEach(async () => {
  host = (await createToken(env, 'default', 'Afni')).token
  const { invite, code } = await createInvite(env, ANA)
  inviteId = invite.id
  token = (await acceptInvite(env, code))?.token ?? ''
  const [row] = await db(env).select().from(invites).where(eq(invites.id, inviteId))
  space = row.workspaceId ?? ''
})

describe('a token link', () => {
  it('gives the same space a new token and ends the old one only when it is used', async () => {
    const project = await makeProject()
    const spaces = await spaceCount()
    const made = answerOf(await runTool(host, 'create_token_link', { inviteId }))
    expect(made).toMatchObject({ name: 'Ana', status: 'waiting', tokenLink: true })
    expect(JSON.stringify(made)).not.toContain('tackspace_')

    const before = await (await open(codeIn(made.link))).text()
    expect(before).toContain('Get a new token for Tack')
    expect((await rpc(token, 'tools/list')).status).toBe(200)

    const html = await (await press(codeIn(made.link))).text()
    expect(html).toContain('Your new token is ready')
    expect(html).toContain('claude mcp remove tack')
    const fresh = tokenIn(html)
    expect(fresh).not.toBe(token)
    expect((await call('/admin/whoami', { headers: bearer(token) })).status).toBe(401)
    const { projects } = answerOf(await runTool(fresh, 'list_projects'))
    expect(projects.map((p: { id: string }) => p.id)).toEqual([project.id])
    expect(await liveTokens()).toHaveLength(1)
    expect(await spaceCount()).toBe(spaces)
    expect((await press(codeIn(made.link))).status).toBe(404)
  })

  it('makes one token when it is pressed twice at once', async () => {
    const { code } = await createTokenLink(env, inviteId)
    const pages = await Promise.all([press(code), press(code)])
    expect(pages.map((res) => res.status).sort()).toEqual([200, 404])
    expect(await liveTokens()).toHaveLength(1)
  })

  it('cancels the link before it', async () => {
    const first = await createTokenLink(env, inviteId)
    const second = await createTokenLink(env, inviteId)
    expect((await press(first.code)).status).toBe(404)
    expect((await press(second.code)).status).toBe(200)
  })

  it('stops working when the invite is revoked, and can be made again after', async () => {
    const { code } = await createTokenLink(env, inviteId)
    await revokeInvite(env, inviteId)
    expect((await press(code)).status).toBe(404)
    expect(await liveTokens()).toHaveLength(0)
    const again = await createTokenLink(env, inviteId)
    expect((await press(again.code)).status).toBe(200)
    expect(await liveTokens()).toHaveLength(1)
  })

  it('touches no other space', async () => {
    const other = await createInvite(env, { name: 'Bo', email: 'bo@example.com' })
    const bo = (await acceptInvite(env, other.code))?.token ?? ''
    const { code } = await createTokenLink(env, inviteId)
    await press(code)
    expect((await rpc(bo, 'tools/list')).status).toBe(200)
    expect((await rpc(host, 'tools/list')).status).toBe(200)
  })
})

const bearer = (value: string) => ({
  Authorization: `Bearer ${value}`,
  'CF-Connecting-IP': crypto.randomUUID(),
})

it.each([
  ['create_token_link', {}],
  ['pause_space', { paused: true }],
] as const)('%s needs an accepted invite', async (tool, rest) => {
  const { invite } = await createInvite(env, ANA)
  const waiting = await runTool(host, tool, { inviteId: invite.id, ...rest })
  expect(answerOf(waiting)).toEqual({ error: 'not_accepted' })
  const unknown = await runTool(host, tool, { inviteId: crypto.randomUUID(), ...rest })
  expect(answerOf(unknown)).toEqual({ error: 'not_found' })
})

describe('a paused space', () => {
  const pause = (paused: boolean) => runTool(host, 'pause_space', { inviteId, paused })

  it('refuses reading, posting, signing in and its tokens, then comes back unchanged', async () => {
    const project = await makeProject()
    const visitor = await signIn(project)
    const post = () =>
      call('/v1/threads', {
        method: 'POST',
        headers: visitor.headers,
        body: JSON.stringify(validInput()),
      })
    const read = () => call('/v1/threads', { headers: visitor.headers })
    expect((await post()).status).toBe(201)

    expect(answerOf(await pause(true))).toMatchObject({ paused: true })
    for (const res of [
      await read(),
      await post(),
      await call('/v1/boot', { headers: headersFor(project) }),
      await call('/v1/session', { method: 'POST', headers: headersFor(project), body: '{}' }),
      await call('/admin/projects', { headers: bearer(token) }),
      await call('/mcp', { method: 'POST', headers: bearer(token), body: '{}' }),
    ]) {
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'space_paused' })
    }
    const listed = answerOf(await runTool(host, 'list_invites')).invites
    expect(listed.find((i: { id: string }) => i.id === inviteId)).toMatchObject({ paused: true })

    await pause(false)
    const { threads } = (await (await read()).json()) as { threads: unknown[] }
    expect(threads).toHaveLength(1)
    expect((await post()).status).toBe(201)
    expect((await rpc(token, 'tools/list')).status).toBe(200)
  })

  it('does not tell someone without the review code', async () => {
    const project = await makeProject()
    await pauseSpace(env, inviteId, true)
    const headers = { ...headersFor(project), 'X-Tack-Review': 'wrong' }
    expect((await call('/v1/boot', { headers })).status).toBe(401)
  })

  it('cannot be claimed until it is back', async () => {
    const ana = { subject: 'ana', email: ANA.email, name: 'Ana', picture: null }
    await pauseSpace(env, inviteId, true)
    const { id } = await signInUser(env, ana)
    expect(await isOwner(env, space, id)).toBe(false)
    await pauseSpace(env, inviteId, false)
    await signInUser(env, ana)
    expect(await isOwner(env, space, id)).toBe(true)
  })

  it('leaves the host and other spaces alone', async () => {
    const other = await createInvite(env, { name: 'Bo', email: 'bo@example.com' })
    const bo = (await acceptInvite(env, other.code))?.token ?? ''
    await pauseSpace(env, inviteId, true)
    expect((await rpc(bo, 'tools/list')).status).toBe(200)
    expect((await rpc(host, 'tools/list')).status).toBe(200)
  })
})
