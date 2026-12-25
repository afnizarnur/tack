import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  buildCreateSql,
  buildListSql,
  buildRevokeSql,
  countReturnedRows,
  parseArgs,
  validateOwnerName,
} from '../scripts/token-lib'
import { db } from '../src/db/client'
import { tokens } from '../src/db/schema'
import { newId, sha256Hex } from '../src/lib/ids'
import { createToken, revokeToken, verifyToken } from '../src/services/tokens'
import { call } from './helpers'

const rawTokenRow = async (id: string) =>
  (await db(env).select().from(tokens).where(eq(tokens.id, id)))[0]

const whoami = (auth?: string, extra: Record<string, string> = {}) =>
  call('/admin/whoami', {
    headers: {
      ...(auth ? { Authorization: auth } : {}),
      'CF-Connecting-IP': crypto.randomUUID(),
      ...extra,
    },
  })

describe('tokens service', () => {
  it('creates, verifies and revokes a token', async () => {
    const { id, token } = await createToken(env, 'default', 'Afnizar')
    expect(token).toMatch(/^tack_[A-Za-z0-9_-]{43}$/)
    const row = await rawTokenRow(id)
    expect(row.hash).toBe(await sha256Hex(token))
    expect(row.hash).not.toBe(token)
    expect(await verifyToken(env, `Bearer ${token}`)).toEqual({
      tokenId: id,
      ownerName: 'Afnizar',
      workspaceId: 'default',
    })
    await revokeToken(env, id)
    expect(await verifyToken(env, `Bearer ${token}`)).toBeNull()
  })

  it('rejects bad owner names', async () => {
    await expect(createToken(env, 'default', '   ')).rejects.toMatchObject({
      code: 'invalid_input',
      status: 400,
    })
    await expect(createToken(env, 'default', 'x'.repeat(61))).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect((await createToken(env, 'default', '  Ana  ')).id).toBeTruthy()
  })

  it('keeps the first revokedAt when revoked twice, and ignores unknown ids', async () => {
    const { id } = await createToken(env, 'default', 'Twice')
    await revokeToken(env, id)
    const first = (await rawTokenRow(id)).revokedAt
    expect(first).not.toBeNull()
    await new Promise((r) => setTimeout(r, 5))
    await revokeToken(env, id)
    expect((await rawTokenRow(id)).revokedAt).toBe(first)
    await expect(revokeToken(env, crypto.randomUUID())).resolves.toBeUndefined()
  })

  it('returns null for non-tack values', async () => {
    expect(await verifyToken(env, 'Bearer nope')).toBeNull()
    expect(await verifyToken(env, 'Basic abc')).toBeNull()
  })
})

describe('token middleware', () => {
  it('guards /admin/whoami', async () => {
    const { id, token } = await createToken(env, 'default', 'Afnizar')
    const ok = await whoami(`Bearer ${token}`)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ownerName: 'Afnizar' })
    expect((await whoami()).status).toBe(401)
    expect(await (await whoami()).json()).toEqual({ error: 'invalid_token' })
    expect((await whoami('Bearer tack_wrong')).status).toBe(401)
    await revokeToken(env, id)
    expect((await whoami(`Bearer ${token}`)).status).toBe(401)
    const mcp = await call('/mcp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: '{}',
    })
    expect(mcp.status).toBe(401)
  })

  it('accepts a lowercase scheme', async () => {
    const { token } = await createToken(env, 'default', 'Lower')
    expect((await whoami(`bearer ${token}`)).status).toBe(200)
  })

  it('rejects other schemes and non-tack tokens', async () => {
    const { token } = await createToken(env, 'default', 'Scheme')
    expect((await whoami(`Basic ${btoa('a:b')}`)).status).toBe(401)
    expect((await whoami(`Basic ${token}`)).status).toBe(401)
    expect((await whoami('Bearer abc123')).status).toBe(401)
  })

  it('sends no CORS headers', async () => {
    const { token } = await createToken(env, 'default', 'Cors')
    const res = await whoami(`Bearer ${token}`, { Origin: 'https://evil.example' })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const denied = await whoami(undefined, { Origin: 'https://evil.example' })
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('guards /mcp with the token', async () => {
    const { token } = await createToken(env, 'default', 'Mcp')
    expect((await call('/mcp', { method: 'POST', body: '{}' })).status).toBe(401)
    const headers = { Authorization: `Bearer ${token}`, 'CF-Connecting-IP': crypto.randomUUID() }
    expect((await call('/mcp', { method: 'POST', headers, body: '{}' })).status).not.toBe(501)
  })
})

describe('token script helpers', () => {
  it('validates owner names', () => {
    expect(validateOwnerName('  Afnizar Nur ')).toBe('Afnizar Nur')
    for (const bad of ["O'Brien", 'a\\b', 'a;b', 'a\nb', 'a\u0000b', '', '   ', 'x'.repeat(61)]) {
      expect(() => validateOwnerName(bad)).toThrow()
    }
  })

  it('parses arguments', () => {
    expect(parseArgs(['create', 'Ana'])).toEqual({
      command: 'create',
      ownerName: 'Ana',
      remote: false,
    })
    expect(parseArgs(['create', 'Ana', '--remote'])).toEqual({
      command: 'create',
      ownerName: 'Ana',
      remote: true,
    })
    expect(parseArgs(['list'])).toEqual({ command: 'list', remote: false })
    const id = crypto.randomUUID()
    expect(parseArgs(['revoke', id, '--remote'])).toEqual({ command: 'revoke', id, remote: true })
    expect(() => parseArgs([])).toThrow()
    expect(() => parseArgs(['revoke', 'not-a-uuid'])).toThrow()
    expect(() => parseArgs(['create'])).toThrow()
    expect(() => parseArgs(['create', "x'y"])).toThrow()
    expect(() => parseArgs(['list', 'extra'])).toThrow()
    expect(() => parseArgs(['nuke'])).toThrow()
    expect(() => parseArgs(['list', '--bogus'])).toThrow()
  })

  it('builds SQL with the hash and never the token', async () => {
    const token = 'tack_secretsecretsecretsecretsecretsecretsecret1'
    const hash = await sha256Hex(token)
    const id = crypto.randomUUID()
    const sql = buildCreateSql({ id, ownerName: 'Ana', hash, createdAt: 123 })
    expect(sql).toContain(hash)
    expect(sql).not.toContain(token)
    expect(sql).toContain(`'${id}'`)
    expect(() => buildCreateSql({ id: "x'; DROP", ownerName: 'Ana', hash, createdAt: 1 })).toThrow()
    expect(() => buildCreateSql({ id, ownerName: "a'b", hash, createdAt: 1 })).toThrow()
    expect(() => buildCreateSql({ id, ownerName: 'Ana', hash: 'zz', createdAt: 1 })).toThrow()
    expect(buildRevokeSql(id, 5)).toContain(`'${id}'`)
    expect(buildRevokeSql(id, 5)).toContain('revoked_at IS NULL')
    expect(() => buildRevokeSql('nope', 5)).toThrow()
    expect(buildListSql()).not.toContain('hash')
    expect(buildListSql()).toContain('workspace_id')
  })

  it('counts the rows a revoke changed from wrangler output', () => {
    const changed = JSON.stringify([
      { results: [{ id: 'x' }], success: true, meta: { duration: 0 } },
    ])
    const unchanged = JSON.stringify([{ results: [], success: true, meta: { duration: 0 } }])
    expect(countReturnedRows(changed)).toBe(1)
    expect(countReturnedRows(`⛅️ wrangler\n${unchanged}`)).toBe(0)
    expect(() => countReturnedRows('not json')).toThrow()
    expect(() => countReturnedRows('[{"success":false}]')).toThrow()
  })
})

describe('tokens from before the rename', () => {
  it('still work', async () => {
    const token = `stet_${'a'.repeat(43)}`
    const id = newId()
    await db(env)
      .insert(tokens)
      .values({
        id,
        workspaceId: 'default',
        ownerName: 'Early',
        hash: await sha256Hex(token),
        createdAt: 0,
      })
    expect(await verifyToken(env, `Bearer ${token}`)).toEqual({
      tokenId: id,
      ownerName: 'Early',
      workspaceId: 'default',
    })
  })
})

describe('/admin/projects', () => {
  it('creates and lists projects with their setup, for token holders only', async () => {
    const { token } = await createToken(env, 'default', 'Afnizar')
    const send = (method: string, body?: unknown, auth = `Bearer ${token}`) =>
      call('/admin/projects', {
        method,
        headers: { Authorization: auth, 'CF-Connecting-IP': crypto.randomUUID() },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    expect((await send('GET', undefined, 'Bearer nope')).status).toBe(401)
    expect((await send('POST', { name: 'x' }, 'Bearer nope')).status).toBe(401)
    expect((await send('POST', { name: ' ' })).status).toBe(400)

    const made = await send('POST', { name: 'card', allowedOrigins: ['https://p.example.com'] })
    expect(made.status).toBe(201)
    const project = (await made.json()) as { id: string; key: string; reviewCode: string }
    const listed = (await (await send('GET')).json()) as { projects: { id: string }[] }
    expect(listed.projects.find((p) => p.id === project.id)).toMatchObject({
      name: 'card',
      key: project.key,
      reviewParam: `?review=${project.reviewCode}`,
    })
    const shop = await send('POST', {
      name: 'shop',
      allowedOrigins: ['https://p.example.com'],
      address: 'https://p.example.com/shop/',
    })
    const { reviewCode, reviewLink } = (await shop.json()) as Record<string, string>
    expect(reviewLink).toBe(`https://p.example.com/shop/?review=${reviewCode}`)
  })
})
