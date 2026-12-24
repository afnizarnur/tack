import { env } from 'cloudflare:workers'
import { Hono } from 'hono'
import { expect, it } from 'vitest'
import type { Env } from '../src/env'
import { privacyPage } from '../src/routes/privacy'
import { call } from './helpers'

const page = async (settings: Pick<Env, 'HOST_NAME' | 'CONTACT_EMAIL'>) => {
  const app = new Hono<{ Bindings: Env }>().get('/privacy', privacyPage)
  const res = await app.request('/privacy', {}, { ...env, ...settings })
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

it('is served by the Worker with its security headers', async () => {
  const res = await call('/privacy')
  expect(res.status).toBe(200)
  expect(res.headers.get('Content-Type')).toMatch(/^text\/html/)
  expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  expect(res.headers.get('Content-Security-Policy')).toBe(
    "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  )
})
