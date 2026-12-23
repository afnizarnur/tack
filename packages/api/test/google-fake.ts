import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { vi } from 'vitest'
import type { Env } from '../src/env'

export const CLIENT_ID = 'client-1.apps.googleusercontent.com'
export const settings = { GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: 'secret-1' }

export const withGoogle = (env: Env): Env => ({ ...env, ...settings })

const KID = 'test-key'
const good = await generateKeyPair('RS256')
const other = await generateKeyPair('RS256')

export type Claims = Record<string, unknown>

export const goodClaims = (nonce: string, overrides: Claims = {}): Claims => ({
  iss: 'https://accounts.google.com',
  aud: CLIENT_ID,
  sub: 'google-1',
  email: 'nico@example.com',
  email_verified: true,
  name: 'Nico',
  picture: 'https://lh3.googleusercontent.com/a/x',
  nonce,
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
  ...overrides,
})

export const signToken = (claims: Claims, key: 'good' | 'other' = 'good') =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: KID })
    .sign((key === 'good' ? good : other).privateKey)

const encode = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

export const unsignedToken = (claims: Claims) =>
  `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.`

export function fakeGoogle(idTokenFor: (body: URLSearchParams) => Promise<string> | string) {
  const tokenCalls: URLSearchParams[] = []
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
      const jwk = await exportJWK(good.publicKey)
      return Response.json({ keys: [{ ...jwk, kid: KID, alg: 'RS256', use: 'sig' }] })
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      const body = new URLSearchParams(String(init?.body))
      tokenCalls.push(body)
      return Response.json({ id_token: await idTokenFor(body), access_token: 'never-store-me' })
    }
    throw new Error(`unexpected fetch: ${url}`)
  })
  return { tokenCalls, restore: () => spy.mockRestore() }
}
