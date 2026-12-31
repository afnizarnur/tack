import { env } from 'cloudflare:workers'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { Env } from '../src/env'
import { privacyPage } from '../src/routes/privacy'
import { termsPage } from '../src/routes/terms'
import { call } from './helpers'

const page = async (
  settings: Pick<Env, 'HOST_NAME' | 'CONTACT_EMAIL' | 'REVIEWERS'>,
  path = '/privacy',
) => {
  const app = new Hono<{ Bindings: Env }>().get('/privacy', privacyPage).get('/terms', termsPage)
  const res = await app.request(path, {}, { ...env, ...settings })
  return (await res.text()).replace(/\s+/g, ' ')
}

it('names the person running this Tack', async () => {
  const text = await page({ HOST_NAME: 'Ana Díaz', CONTACT_EMAIL: 'ana@example.com' })
  expect(text).toContain('Tack is run by Ana Díaz.')
  expect(text).toContain('<a href="mailto:ana@example.com">ana@example.com</a>')
  expect(text).not.toContain('has not added their details yet')
  expect(text).toContain(
    'The person running this Tack can also reach what is stored in its database',
  )
})

it('escapes the settings', async () => {
  const text = await page({
    HOST_NAME: '<script>alert(1)</script>',
    CONTACT_EMAIL: '"><img src=x>@example.com',
  })
  expect(text).not.toContain('<script>')
  expect(text).not.toContain('<img')
  expect(text).toContain('&lt;script&gt;')
})

it('says so when the settings are missing', async () => {
  for (const settings of [{}, { HOST_NAME: ' ', CONTACT_EMAIL: '' }]) {
    const text = await page({ HOST_NAME: undefined, CONTACT_EMAIL: undefined, ...settings })
    expect(text.match(/has not added their details yet/g)).toHaveLength(2)
    expect(text).not.toContain('mailto:')
  }
})

it.each(['/privacy', '/terms'])('%s is served with its security headers', async (path) => {
  const res = await call(path)
  expect(res.status).toBe(200)
  expect(res.headers.get('Content-Type')).toMatch(/^text\/html/)
  expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  expect(res.headers.get('Content-Security-Policy')).toBe(
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  )
})

it('has terms that name who runs it and escape the settings', async () => {
  const text = await page({ HOST_NAME: 'Ana <b>', CONTACT_EMAIL: 'ana@example.com' }, '/terms')
  expect(text).toContain('Tack is run by Ana &lt;b&gt;.')
  expect(text).toContain('Write to <a href="mailto:ana@example.com">')
  const missing = await page({ HOST_NAME: '', CONTACT_EMAIL: '' }, '/terms')
  expect(missing.match(/has not added their details yet/g)).toHaveLength(2)
})

describe('on a Tack where people type a name', () => {
  const guests = { HOST_NAME: 'Ana', CONTACT_EMAIL: 'ana@example.com', REVIEWERS: 'guests' }

  it('covers the name and the key, and leaves Google out', async () => {
    const text = await page(guests)
    expect(text).toContain('Tack keeps the name you type and shows it next to your comments.')
    expect(text).toContain('it does not check the name')
    expect(text).toContain('stops working after a year without use')
    expect(text).toContain('To have your comments and your name erased, write to')
    expect(text).not.toContain('Google')
    expect(text).not.toContain('photo')
    expect(text).not.toContain('30 days')
  })

  it('still names who runs it and who can read the database', async () => {
    const text = await page(guests)
    expect(text).toContain('Tack is run by Ana.')
    expect(text).toContain('can also reach what is stored in its database')
    const missing = await page({ REVIEWERS: 'guests', HOST_NAME: '', CONTACT_EMAIL: '' })
    expect(missing.match(/has not added their details yet/g)).toHaveLength(2)
  })

  it('says nothing about typed names with Google', async () => {
    const text = await page({ ...guests, REVIEWERS: 'google' })
    expect(text).toContain('From your Google account')
    expect(text).not.toContain('name you type')
  })
})
