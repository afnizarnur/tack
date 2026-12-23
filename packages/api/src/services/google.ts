import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from '../env'
import { base64UrlSha256 } from '../lib/ids'
import type { GoogleProfile } from './users'

const TIMEOUT_MS = 10_000

const GOOGLE = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  keys: 'https://www.googleapis.com/oauth2/v3/certs',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
}

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

function keysFrom(url: string) {
  const known = keySets.get(url)
  if (known) return known
  const keys = createRemoteJWKSet(new URL(url), { timeoutDuration: TIMEOUT_MS })
  keySets.set(url, keys)
  return keys
}

function endpoints(env: Env): typeof GOOGLE {
  if (!env.GOOGLE_TEST_BASE) return GOOGLE
  const base = new URL(env.GOOGLE_TEST_BASE)
  if (base.hostname !== 'localhost') throw new Error('GOOGLE_TEST_BASE must be on localhost')
  return {
    authorize: `${base.origin}/auth`,
    token: `${base.origin}/token`,
    keys: `${base.origin}/certs`,
    issuers: [base.origin],
  }
}

export function missingSettings(env: Env): string[] {
  return (['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const).filter((name) => !env[name])
}

export async function googleUrl(
  env: Env,
  input: { redirectUri: string; state: string; nonce: string; verifier: string },
): Promise<string> {
  const url = new URL(endpoints(env).authorize)
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: input.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state: input.state,
    nonce: input.nonce,
    code_challenge: await base64UrlSha256(input.verifier),
    code_challenge_method: 'S256',
  }).toString()
  return url.toString()
}

export async function profileFromCode(
  env: Env,
  input: { code: string; redirectUri: string; nonce: string; verifier: string },
): Promise<GoogleProfile> {
  const { token, keys, issuers } = endpoints(env)
  const res = await fetch(token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      client_id: env.GOOGLE_CLIENT_ID ?? '',
      client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
      redirect_uri: input.redirectUri,
      code_verifier: input.verifier,
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`google refused the code (${res.status})`)
  const { id_token: idToken } = (await res.json()) as { id_token?: unknown }
  if (typeof idToken !== 'string') throw new Error('google sent no id token')

  const { payload } = await jwtVerify(idToken, keysFrom(keys), {
    algorithms: ['RS256'],
    audience: env.GOOGLE_CLIENT_ID,
    issuer: issuers,
    requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
  })
  if (payload.nonce !== input.nonce) throw new Error('nonce mismatch')
  if (typeof payload.email !== 'string' || payload.email_verified !== true) {
    throw new Error('email not verified')
  }
  return {
    subject: payload.sub as string,
    email: payload.email,
    name: typeof payload.name === 'string' ? payload.name : '',
    picture: typeof payload.picture === 'string' ? payload.picture : null,
  }
}
