import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { googleUrl, missingSettings, profileFromCode } from '../src/services/google'
import {
  CLIENT_ID,
  type Claims,
  fakeGoogle,
  goodClaims,
  signToken,
  unsignedToken,
  withGoogle,
} from './google-fake'

const google = withGoogle(env)
const input = {
  code: 'code-1',
  redirectUri: 'https://tack.test/auth/google/callback',
  nonce: 'nonce-1',
  verifier: 'verifier-1',
}

afterEach(() => vi.restoreAllMocks())

describe('missingSettings', () => {
  it('names each missing setting', () => {
    expect(
      missingSettings({ ...google, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: undefined }),
    ).toEqual(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'])
    expect(missingSettings(google)).toEqual([])
  })
})

describe('googleUrl', () => {
  it('asks only for name, email and photo, with PKCE and the account picker', async () => {
    const url = new URL(
      await googleUrl(google, {
        redirectUri: input.redirectUri,
        state: 'state-1',
        nonce: 'nonce-1',
        verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      }),
    )
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CLIENT_ID,
      redirect_uri: input.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state: 'state-1',
      nonce: 'nonce-1',
      code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      code_challenge_method: 'S256',
    })
  })

  it('refuses a test address that is not localhost', async () => {
    const bad = { ...google, GOOGLE_TEST_BASE: 'https://evil.test' }
    await expect(
      googleUrl(bad, { redirectUri: 'x', state: 's', nonce: 'n', verifier: 'v' }),
    ).rejects.toThrow('GOOGLE_TEST_BASE')
    await expect(profileFromCode(bad, input)).rejects.toThrow('GOOGLE_TEST_BASE')
  })
})

describe('profileFromCode', () => {
  it('returns the person for a valid token', async () => {
    const { tokenCalls } = fakeGoogle(() => signToken(goodClaims('nonce-1')))
    expect(await profileFromCode(google, input)).toEqual({
      subject: 'google-1',
      email: 'nico@example.com',
      name: 'Nico',
      picture: 'https://lh3.googleusercontent.com/a/x',
    })
    expect(Object.fromEntries(tokenCalls[0])).toEqual({
      grant_type: 'authorization_code',
      code: 'code-1',
      client_id: CLIENT_ID,
      client_secret: 'secret-1',
      redirect_uri: input.redirectUri,
      code_verifier: 'verifier-1',
    })
  })

  it('accepts an account without a name or photo', async () => {
    fakeGoogle(() => signToken(goodClaims('nonce-1', { name: undefined, picture: undefined })))
    expect(await profileFromCode(google, input)).toMatchObject({ name: '', picture: null })
  })

  const past = Math.floor(Date.now() / 1000) - 3600
  it.each<[string, Claims]>([
    ['another audience', { aud: 'someone-else' }],
    ['another issuer', { iss: 'https://evil.test' }],
    ['an expired token', { exp: past }],
    ['a token without expiry', { exp: undefined }],
    ['another nonce', { nonce: 'nonce-2' }],
    ['no nonce', { nonce: undefined }],
    ['an unverified email', { email_verified: false }],
    ['no email', { email: undefined }],
    ['no subject', { sub: undefined }],
  ])('rejects %s', async (_, overrides) => {
    fakeGoogle(() => signToken(goodClaims('nonce-1', overrides)))
    await expect(profileFromCode(google, input)).rejects.toThrow()
  })

  it('rejects a token signed with another key', async () => {
    fakeGoogle(() => signToken(goodClaims('nonce-1'), 'other'))
    await expect(profileFromCode(google, input)).rejects.toThrow()
  })

  it('rejects an unsigned token', async () => {
    fakeGoogle(() => unsignedToken(goodClaims('nonce-1')))
    await expect(profileFromCode(google, input)).rejects.toThrow()
  })

  it('rejects when Google refuses the code', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    )
    await expect(profileFromCode(google, input)).rejects.toThrow('google refused the code')
  })
})
