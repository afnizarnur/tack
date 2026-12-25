import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/client'
import { invites, members, tokens, workspaces } from '../src/db/schema'
import type { Env } from '../src/env'
import { sha256Hex } from '../src/lib/ids'
import { acceptInvite, createInvite, listInvites, revokeInvite } from '../src/services/invites'
import { createProject } from '../src/services/projects'
import { createToken } from '../src/services/tokens'
import { isOwner, signInUser } from '../src/services/users'
import { answerOf, call, headersFor, runTool, signIn } from './helpers'

const BASE = 'http://tack.test'
const DAY = 24 * 60 * 60 * 1000
const ANA = { name: 'Ana', email: 'ana@example.com' }

const open = (code: string, method = 'GET') =>
  call(`/invite/${code}`, { method, headers: { 'CF-Connecting-IP': crypto.randomUUID() } })

const accept = (code: string, headers: Record<string, string> = { Origin: BASE }) =>
  call(`/invite/${code}`, {
    method: 'POST',
    headers: { 'CF-Connecting-IP': crypto.randomUUID(), ...headers },
  })

const inviteRow = async (id: string) =>
  (await db(env).select().from(invites).where(eq(invites.id, id)))[0]

const invitedSpaces = async () =>
  (await db(env).select().from(workspaces)).filter((w) => w.id !== 'default')

const tokenIn = (html: string) => /tackspace_[A-Za-z0-9_-]{43}/.exec(html)?.[0] ?? ''

async function badPage() {
  const res = await open('0'.repeat(48))
  return { status: res.status, body: withoutNonce(await res.text()) }
}

const withoutNonce = (html: string) => html.replaceAll(/nonce="[^"]+"/g, '')

async function expectBad(res: Response) {
  const { status, body } = await badPage()
  expect(status).toBe(404)
  expect(res.status).toBe(status)
  expect(withoutNonce(await res.text())).toBe(body)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createInvite', () => {
  it('keeps a hash of the code, a clean email and an end date in 7 days', async () => {
    const before = Date.now()
    const { invite, code } = await createInvite(env, { name: '  Ana ', email: ' Ana@Example.COM ' })
    expect(code).toMatch(/^[0-9a-f]{48}$/)
    expect(invite).toMatchObject({ name: 'Ana', email: 'ana@example.com', status: 'waiting' })
    const row = await inviteRow(invite.id)
    expect(row.codeHash).toBe(await sha256Hex(code))
    expect(JSON.stringify(row)).not.toContain(code)
    expect(row.expiresAt - row.createdAt).toBe(7 * DAY)
    expect(row.createdAt).toBeGreaterThanOrEqual(before)
    expect(await invitedSpaces()).toEqual([])
  })

  it.each([
    { ...ANA, name: '  ' },
    { ...ANA, name: 'x'.repeat(61) },
    { ...ANA, name: 'a\nb' },
    { ...ANA, email: 'ana' },
    { ...ANA, email: '' },
    { ...ANA, email: `${'a'.repeat(250)}@example.com` },
  ])('refuses %j', async (input) => {
    await expect(createInvite(env, input)).rejects.toMatchObject({ code: 'invalid_input' })
  })
})

describe('the invite page', () => {
  it('shows a form and does not spend the invite', async () => {
    const { invite, code } = await createInvite(env, ANA)
    for (const method of ['GET', 'HEAD', 'GET']) {
      expect((await open(code, method)).status).toBe(200)
    }
    const html = await (await open(code)).text()
    expect(html).toContain('<form method="post">')
    expect(html).toContain('Ana')
    expect(html).not.toContain(code)
    expect(html).not.toContain(ANA.email)
    expect((await inviteRow(invite.id)).acceptedAt).toBeNull()
    expect(await invitedSpaces()).toEqual([])
    expect((await accept(code)).status).toBe(200)
  })

  it('escapes the name', async () => {
    const name = `<img src=x onerror="alert('1')">&`
    const { code } = await createInvite(env, { ...ANA, name })
    const html = await (await open(code)).text()
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=&quot;')
  })

  it('escapes the email after accepting', async () => {
    const { invite, code } = await createInvite(env, ANA)
    await db(env)
      .update(invites)
      .set({ email: '<script>alert(1)</script>@x.co' })
      .where(eq(invites.id, invite.id))
    const html = await (await accept(code)).text()
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('&lt;script&gt;alert(1)')
  })

  it('cannot be stored, framed or sent on as a referrer', async () => {
    const { code } = await createInvite(env, ANA)
    const pages = [await open(code), await accept(code), await accept(code), await open('nope')]
    for (const res of pages) {
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(res.headers.get('Referrer-Policy')).toBe('no-referrer')
      expect(res.headers.get('X-Frame-Options')).toBe('DENY')
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
      const csp = res.headers.get('Content-Security-Policy') ?? ''
      expect(csp).toContain("default-src 'none'")
      expect(csp).toContain("frame-ancestors 'none'")
      expect(csp).not.toContain('unsafe')
    }
    const [form, ...rest] = pages.map((res) => res.headers.get('Content-Security-Policy'))
    expect(form).toContain("form-action 'self'")
    for (const csp of rest) expect(csp).toContain("form-action 'none'")
  })

  it('limits tries by address', async () => {
    const limit = vi.spyOn(env.IP_LIMITER, 'limit').mockResolvedValue({ success: false })
    expect((await open('0'.repeat(48))).status).toBe(429)
    expect(limit).toHaveBeenCalled()
  })
})

describe('accepting', () => {
  it('makes a space and a token that works in it', async () => {
    const { invite, code } = await createInvite(env, ANA)
    const res = await accept(code)
    expect(res.status).toBe(200)
    const token = tokenIn(await res.text())

    const [space, ...more] = await invitedSpaces()
    expect(more).toEqual([])
    expect(space).toMatchObject({ name: 'Ana', ownerEmail: ANA.email })
    const row = await inviteRow(invite.id)
    expect(row).toMatchObject({ workspaceId: space.id, acceptedAt: expect.any(Number) })
    const saved = await db(env).select().from(tokens)
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      workspaceId: space.id,
      ownerName: 'Ana',
      hash: await sha256Hex(token),
      revokedAt: null,
    })
    const made = answerOf(await runTool(token, 'create_project', { name: 'Mine' }))
    expect(made.workspaceId).toBe(space.id)
  })

  it('shows the command and a prompt without the token', async () => {
    const { code } = await createInvite(env, ANA)
    const html = await (await accept(code)).text()
    const token = tokenIn(html)
    const block = (id: string) =>
      (new RegExp(`<pre id="${id}"[^>]*>([^<]*)</pre>`).exec(html)?.[1] ?? '').replaceAll(
        '&quot;',
        '"',
      )
    expect(block('token')).toBe(token)
    expect(block('command')).toBe(
      `claude mcp add --transport http tack ${BASE}/mcp --header "Authorization: Bearer ${token}"`,
    )
    expect(block('prompt')).toContain(`${BASE}/docs/setup.md`)
    expect(block('prompt')).toContain('&lt;head&gt;')
    expect(block('prompt')).not.toContain('tackspace_')
    expect(html).toContain(ANA.email)
    expect(html).not.toContain(code)
    expect(html.match(/<a [^>]*>/g)?.every((a) => a.includes('target="_blank"'))).toBe(true)
  })

  it('works once', async () => {
    const { code } = await createInvite(env, ANA)
    expect((await accept(code)).status).toBe(200)
    await expectBad(await accept(code))
    await expectBad(await open(code))
    expect(await invitedSpaces()).toHaveLength(1)
  })

  it('makes one space when pressed several times at once', async () => {
    const { code } = await createInvite(env, ANA)
    const all = await Promise.all(Array.from({ length: 5 }, () => accept(code)))
    expect(all.map((res) => res.status).sort()).toEqual([200, 404, 404, 404, 404])
    expect(await invitedSpaces()).toHaveLength(1)
    expect(await db(env).select().from(tokens)).toHaveLength(1)
  })

  it('leaves the invite unspent when a step fails, and logs nothing', async () => {
    const { invite, code } = await createInvite(env, ANA)
    const logs = (['log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level))
    await env.DB.exec(
      "create trigger broken before insert on tokens begin select raise(abort, 'broken'); end",
    )
    const res = await accept(code)
    expect(res.status).toBe(500)
    expect(await res.text()).toContain('still works')
    expect(await inviteRow(invite.id)).toMatchObject({ acceptedAt: null, workspaceId: null })
    expect(await invitedSpaces()).toEqual([])
    for (const log of logs) expect(log).not.toHaveBeenCalled()

    await env.DB.exec('drop trigger broken')
    expect((await accept(code)).status).toBe(200)
  })

  it('refuses a form sent from another site', async () => {
    const { invite, code } = await createInvite(env, ANA)
    const refused: Record<string, string>[] = [
      {},
      { Origin: 'https://evil.example' },
      { Origin: 'null' },
      { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' },
      { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' },
    ]
    for (const headers of refused) {
      const res = await accept(code, headers)
      expect(res.status).toBe(403)
      const unknown = await accept('0'.repeat(48), headers)
      expect(unknown.status).toBe(403)
    }
    expect((await inviteRow(invite.id)).acceptedAt).toBeNull()
  })

  it('accepts the null origin that browsers send from a page without a referrer', async () => {
    const { code } = await createInvite(env, ANA)
    const res = await accept(code, { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' })
    expect(res.status).toBe(200)
  })
})

describe('a link that does not work', () => {
  it('gives the same page for unknown, expired, revoked and spent codes', async () => {
    const expired = await createInvite(env, ANA)
    await db(env)
      .update(invites)
      .set({ expiresAt: Date.now() })
      .where(eq(invites.id, expired.invite.id))
    const revoked = await createInvite(env, ANA)
    await revokeInvite(env, revoked.invite.id)
    const spent = await createInvite(env, ANA)
    await acceptInvite(env, spent.code)

    for (const code of [expired.code, revoked.code, spent.code, 'nope', '%3Cb%3E', '']) {
      await expectBad(await open(code))
      await expectBad(await accept(code))
    }
    expect(await invitedSpaces()).toHaveLength(1)
  })
})

describe('the invite tools', () => {
  let host: string

  beforeEach(async () => {
    host = (await createToken(env, 'default', 'Host')).token
  })

  it('make a link that is shown once', async () => {
    const made = answerOf(await runTool(host, 'create_invite', ANA))
    expect(made).toMatchObject({ ...ANA, status: 'waiting', id: expect.any(String) })
    expect(made.link).toMatch(/^http:\/\/tack\.test\/invite\/[0-9a-f]{48}$/)
    const listed = await runTool(host, 'list_invites')
    expect(answerOf(listed).invites).toEqual([
      {
        id: made.id,
        ...ANA,
        status: 'waiting',
        tokenLink: false,
        paused: false,
        createdAt: made.createdAt,
        expiresAt: made.expiresAt,
        acceptedAt: null,
        revokedAt: null,
      },
    ])
    expect((await open(made.link.split('/').pop())).status).toBe(200)
  })

  it('say what is wrong with a bad email or id', async () => {
    const bad = await runTool(host, 'create_invite', { ...ANA, email: 'ana' })
    expect(bad.isError).toBe(true)
    expect(answerOf(bad)).toEqual({ error: 'invalid_input' })
    const missing = await runTool(host, 'revoke_invite', { inviteId: crypto.randomUUID() })
    expect(missing.isError).toBe(true)
    expect(answerOf(missing)).toEqual({ error: 'not_found' })
  })

  it('list every state', async () => {
    const waiting = await createInvite(env, { ...ANA, name: 'Waiting' })
    const accepted = await createInvite(env, { ...ANA, name: 'Accepted' })
    await acceptInvite(env, accepted.code)
    const revoked = await createInvite(env, { ...ANA, name: 'Revoked' })
    await revokeInvite(env, revoked.invite.id)
    const expired = await createInvite(env, { ...ANA, name: 'Expired' })
    await db(env).update(invites).set({ expiresAt: 1 }).where(eq(invites.id, expired.invite.id))
    const states = Object.fromEntries((await listInvites(env)).map((i) => [i.name, i.status]))
    expect(states).toEqual({
      Waiting: 'waiting',
      Accepted: 'accepted',
      Revoked: 'revoked',
      Expired: 'expired',
    })
    expect(waiting.invite.status).toBe('waiting')
  })

  it('cancel a waiting invite', async () => {
    const { invite, code } = await createInvite(env, ANA)
    const answer = answerOf(await runTool(host, 'revoke_invite', { inviteId: invite.id }))
    expect(answer).toMatchObject({ revoked: true, endedTokens: 0 })
    await expectBad(await accept(code))
  })

  it("end an accepted space's tokens and nobody else's, and keep its prototypes working", async () => {
    const ana = await createInvite(env, ANA)
    const ben = await createInvite(env, { name: 'Ben', email: 'ben@example.com' })
    const anaToken = (await acceptInvite(env, ana.code))?.token ?? ''
    const benToken = (await acceptInvite(env, ben.code))?.token ?? ''
    const project = answerOf(await runTool(anaToken, 'create_project', { name: 'Mine' }))

    const answer = answerOf(await runTool(host, 'revoke_invite', { inviteId: ana.invite.id }))
    expect(answer).toMatchObject({ revoked: true, endedTokens: 1 })
    expect(answer.note).toContain('prototypes keep working')

    const whoami = (token: string) =>
      call('/admin/whoami', { headers: { Authorization: `Bearer ${token}` } })
    expect((await whoami(anaToken)).status).toBe(401)
    expect((await whoami(benToken)).status).toBe(200)
    expect((await whoami(host)).status).toBe(200)
    expect((await call('/v1/boot', { headers: headersFor(project) })).status).toBe(200)

    const again = answerOf(await runTool(host, 'revoke_invite', { inviteId: ana.invite.id }))
    expect(again).toMatchObject({ revoked: true, endedTokens: 0 })
  })

  it('leave no working token when revoking races accepting', async () => {
    const { invite, code } = await createInvite(env, ANA)
    await Promise.all([acceptInvite(env, code), revokeInvite(env, invite.id)])
    const live = (await db(env).select().from(tokens)).filter(
      (t) => t.workspaceId !== 'default' && t.revokedAt === null,
    )
    expect(live).toEqual([])
  })

  it('do not log the email or code when the database fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await env.DB.exec(
      "create trigger broken before insert on invites begin select raise(abort, 'broken'); end",
    )
    expect(answerOf(await runTool(host, 'create_invite', ANA))).toEqual({ error: 'internal_error' })
    const logged = error.mock.calls
      .flat()
      .map((e) => (e instanceof Error ? `${e.message}${e.stack}` : String(e)))
      .join()
    expect(logged).toContain('broken')
    expect(logged).not.toContain(ANA.email)
  })
})

describe('owner of an invited space', () => {
  const profile = (email: string, subject = email) => ({
    subject,
    email,
    name: 'Ana',
    picture: null,
  })

  async function acceptedSpace(email = ANA.email) {
    const { code } = await createInvite(env, { ...ANA, email })
    await acceptInvite(env, code)
    return (await invitedSpaces()).at(-1)?.id ?? ''
  }

  it('is the first person to sign in with the invited email, in any case', async () => {
    const space = await acceptedSpace('Ana@Example.com')
    const other = await signInUser(env, profile('ben@example.com'))
    expect(await isOwner(env, space, other.id)).toBe(false)
    const ana = await signInUser(env, profile('ANA@example.com'))
    expect(await isOwner(env, space, ana.id)).toBe(true)
    expect(await isOwner(env, 'default', ana.id)).toBe(false)
    const late = await signInUser(env, profile(ANA.email, 'another-account'))
    expect(await isOwner(env, space, late.id)).toBe(false)
    expect(await db(env).select().from(members)).toHaveLength(1)
  })

  it('is nobody while the invite waits', async () => {
    await createInvite(env, ANA)
    await signInUser(env, profile(ANA.email))
    expect(await db(env).select().from(members)).toEqual([])
  })

  it('is not the host', async () => {
    const space = await acceptedSpace()
    const settings: Env = { ...env, OWNER_EMAIL: 'host@example.com' }
    const host = await signInUser(settings, profile('host@example.com'))
    expect(await isOwner(env, 'default', host.id)).toBe(true)
    expect(await isOwner(env, space, host.id)).toBe(false)
  })

  it('can own several spaces, and the space of the host too', async () => {
    const { code } = await createInvite(env, ANA)
    await acceptInvite(env, code)
    await acceptedSpace()
    const ana = await signInUser({ ...env, OWNER_EMAIL: ANA.email }, profile(ANA.email))
    for (const { id } of await db(env).select().from(workspaces)) {
      expect(await isOwner(env, id, ana.id)).toBe(true)
    }
    expect(await db(env).select().from(members)).toHaveLength(3)
  })

  it('has owner rights in that space only', async () => {
    const space = await acceptedSpace()
    const mine = await createProject(env, space, { name: 'Mine' })
    const hosted = await createProject(env, 'default', { name: 'Hosted' })
    const status = async (project: typeof mine) => {
      const { headers } = await signIn(project, { email: ANA.email })
      return (await call('/v1/blocks', { headers })).status
    }
    expect(await status(mine)).toBe(200)
    expect(await status(hosted)).toBe(403)
  })
})
