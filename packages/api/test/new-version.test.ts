import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAdminLink } from '../src/services/admin-links'
import { findNewVersion, isNewer } from '../src/services/new-version'
import { call } from './helpers'

const RELEASES = 'https://github.com/afnizarnur/tack/releases'
const BASE = 'http://tack.test'

const github = (answer: () => Promise<Response> | Response) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer())
const leadsTo = (tag: string) => () =>
  new Response(null, { status: 302, headers: { Location: `${RELEASES}/tag/${tag}` } })
const mine = (version: string) => Object.assign(env, { TACK_VERSION: version })

afterEach(() => {
  vi.restoreAllMocks()
  mine('')
})

describe('isNewer', () => {
  it.each([
    ['v0.7.0', 'v0.6.0', true],
    ['v0.10.0', 'v0.9.0', true],
    ['v1.0.0', 'v0.99.99', true],
    ['v0.6.1', 'v0.6.0', true],
    ['v0.6.0', 'v0.6.0', false],
    ['v0.9.0', 'v0.10.0', false],
    ['v0.7', 'v0.6.0', false],
    ['nightly', 'v0.6.0', false],
    ['v0.7.0', '', false],
  ])('%s against %s: %s', (latest, own, newer) => {
    expect(isNewer(latest, own)).toBe(newer)
  })
})

describe('findNewVersion', () => {
  it('reads the newest release from where GitHub leads, and sends nothing', async () => {
    mine('v0.6.0')
    const asked = github(leadsTo('v0.7.0'))
    expect(await findNewVersion(env)).toBe('v0.7.0')
    expect(asked).toHaveBeenCalledOnce()
    const [url, init] = asked.mock.calls[0]
    expect(url).toBe(`${RELEASES}/latest`)
    expect(Object.keys(init ?? {}).sort()).toEqual(['redirect', 'signal'])
  })

  it('finds nothing when this is the newest', async () => {
    mine('v0.7.0')
    github(leadsTo('v0.7.0'))
    expect(await findNewVersion(env)).toBeNull()
  })

  it('does not ask when it does not know its own version', async () => {
    const asked = github(leadsTo('v0.7.0'))
    expect(await findNewVersion(env)).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it.each([
    ['an error', () => new Response('no', { status: 500 })],
    ['no address', () => new Response(null, { status: 302 })],
    ['another site', () => Response.redirect('https://example.com/releases/tag/v9.0.0')],
    ['a broken line', () => Promise.reject(new Error('offline'))],
  ])('finds nothing after %s', async (_, answer) => {
    mine('v0.6.0')
    github(answer)
    expect(await findNewVersion(env)).toBeNull()
  })

  it('does not wait long for GitHub', async () => {
    mine('v0.6.0')
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('too slow')))
        }),
    )
    const start = Date.now()
    expect(await findNewVersion(env)).toBeNull()
    expect(Date.now() - start).toBeLessThan(2500)
  })
})

describe('the notice on the admin page', () => {
  async function openAdmin() {
    const { code } = await createAdminLink(env)
    const opened = await call(
      `/admin/open/${code}`,
      { method: 'POST', redirect: 'manual', headers: { Origin: BASE } },
      BASE,
    )
    const Cookie = (opened.headers.get('Set-Cookie') ?? '').split(';')[0]
    return (await call('/admin', { headers: { Cookie } }, BASE)).text()
  }

  it('names the version and the command, and links to what is new', async () => {
    mine('v0.6.0')
    github(leadsTo('v0.7.0'))
    const page = await openAdmin()
    expect(page).toContain('Tack 0.7.0 is ready')
    expect(page).toContain('bun run update')
    expect(page).toContain(`href="${RELEASES}/tag/v0.7.0"`)
  })

  it('is not there on the newest version, or when GitHub is down', async () => {
    mine('v0.7.0')
    github(leadsTo('v0.7.0'))
    expect(await openAdmin()).not.toContain('is ready')
    vi.restoreAllMocks()
    mine('v0.6.0')
    github(() => Promise.reject(new Error('offline')))
    const page = await openAdmin()
    expect(page).not.toContain('is ready')
    expect(page).toContain('Invite someone')
  })

  it('asks GitHub only for the signed-in host', async () => {
    mine('v0.6.0')
    const asked = github(leadsTo('v0.7.0'))
    expect(await (await call('/admin', {}, BASE)).text()).not.toContain('is ready')
    expect(asked).not.toHaveBeenCalled()
  })
})
