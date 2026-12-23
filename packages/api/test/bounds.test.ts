import { describe, expect, it } from 'vitest'
import { call, seedProject, signIn, validInput } from './helpers'

async function setup(allowedOrigins = ['https://proto.pages.dev']) {
  const project = await seedProject({ allowedOrigins })
  const { headers } = await signIn(project)
  const post = (body: unknown) =>
    call('/v1/threads', { method: 'POST', headers, body: JSON.stringify(body) })
  return { project, headers, post }
}

const values = (count: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`p${i}`, { value: 'v' }]))

describe('cors', () => {
  it('allows PUT in preflight', async () => {
    const res = await call('/v1/threads/x/resolved-changes', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://proto.pages.dev',
        'Access-Control-Request-Method': 'PUT',
        'CF-Connecting-IP': crypto.randomUUID(),
      },
    })
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('PUT')
  })
})

describe('input bounds', () => {
  it('rejects bodies over 64 KB with 413', async () => {
    const { post } = await setup()
    const res = await post(validInput({ body: 'x'.repeat(70 * 1024) }))
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'payload_too_large' })
  })

  it('rejects over-long and malformed fields with 400', async () => {
    const { post } = await setup()
    const base = validInput()
    const cases: Record<string, unknown> = {
      selector: validInput({ anchor: { ...base.anchor, selector: 'a'.repeat(2001) } }),
      stableId: validInput({ anchor: { ...base.anchor, stableId: 'a'.repeat(201) } }),
      anchorText: validInput({ anchor: { ...base.anchor, text: 'a'.repeat(501) } }),
      negativeIndex: validInput({ anchor: { ...base.anchor, index: -1 } }),
      userAgent: validInput({ userAgent: 'a'.repeat(513) }),
      deployVersion: validInput({ deployVersion: 'a'.repeat(201) }),
      pageUrl: validInput({ pageUrl: `https://proto.pages.dev/${'a'.repeat(2000)}` }),
      manyValues: validInput({ element: { text: '', values: values(61), markup: '' } }),
      longKey: validInput({
        element: { text: '', values: { ['k'.repeat(61)]: { value: 'v' } }, markup: '' },
      }),
      longValue: validInput({
        element: { text: '', values: { a: { value: 'v'.repeat(301) } }, markup: '' },
      }),
      longToken: validInput({
        element: { text: '', values: { a: { value: 'v', token: 't'.repeat(121) } }, markup: '' },
      }),
      hugeText: validInput({ element: { text: 'x'.repeat(20001), values: {}, markup: '' } }),
      hugeMarkup: validInput({ element: { text: '', values: {}, markup: 'x'.repeat(20001) } }),
      width0: validInput({ viewport: { width: 0, height: 800 } }),
      widthFraction: validInput({ viewport: { width: -5.5, height: 800 } }),
      widthHuge: validInput({ viewport: { width: 20001, height: 800 } }),
      heightHuge: validInput({ viewport: { width: 800, height: 20001 } }),
    }
    for (const [name, body] of Object.entries(cases)) {
      const res = await post(body)
      expect(res.status, name).toBe(400)
      expect((await res.json<{ error: string }>()).error, name).toBe('invalid_input')
    }
  })

  it('accepts 60 values and null kind', async () => {
    const { post } = await setup()
    const res = await post(
      validInput({ kind: null, element: { text: 'a', values: values(60), markup: '' } }),
    )
    expect(res.status).toBe(201)
    expect((await res.json<{ kind: unknown }>()).kind).toBeNull()
  })
})

describe('page urls', () => {
  it('rejects other schemes and foreign origins, accepts localhost', async () => {
    const { post } = await setup()
    expect((await post(validInput({ pageUrl: 'javascript:alert(1)' }))).status).toBe(400)
    expect((await post(validInput({ pageUrl: 'ftp://proto.pages.dev/x' }))).status).toBe(400)
    expect((await post(validInput({ pageUrl: 'https://evil.example.org/x' }))).status).toBe(400)
    expect((await post(validInput({ pageUrl: 'http://localhost:3000/x' }))).status).toBe(201)
  })
})

describe('list responses', () => {
  it('omits markup in lists, keeps it in detail, and honours limit', async () => {
    const { headers, post } = await setup()
    for (let i = 0; i < 3; i++) expect((await post(validInput())).status).toBe(201)

    const list = await (await call('/v1/threads', { headers })).json<{
      threads: { id: string; element: Record<string, unknown> }[]
    }>()
    expect(list.threads).toHaveLength(3)
    for (const t of list.threads) {
      expect(t.element).not.toHaveProperty('markup')
      expect(t.element).toHaveProperty('text')
      expect(t.element).toHaveProperty('values')
    }
    const detail = await (await call(`/v1/threads/${list.threads[0].id}`, { headers })).json<{
      element: { markup: string }
    }>()
    expect(detail.element.markup).toBe('<h1>Welcome</h1>')

    const one = await (await call('/v1/threads?limit=1', { headers })).json<{
      threads: unknown[]
    }>()
    expect(one.threads).toHaveLength(1)
    for (const bad of ['0', '501', 'abc', '1.5', '-1', '']) {
      const res = await call(`/v1/threads?limit=${bad}`, { headers })
      expect(res.status, bad).toBe(400)
    }
  })
})
