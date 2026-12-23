import { exportJWK, generateKeyPair, SignJWT } from 'jose'

const port = Number(process.env.PORT ?? 4180)
const issuer = `http://localhost:${port}`
const KID = 'e2e'
const { privateKey, publicKey } = await generateKeyPair('RS256')

type Grant = { email: string; name: string; picture: string; nonce: string; challenge: string }

const encode = (grant: Grant) => Buffer.from(JSON.stringify(grant)).toString('base64url')
const decode = (code: string) => JSON.parse(Buffer.from(code, 'base64url').toString()) as Grant
const attribute = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Buffer.from(digest).toString('base64url')
}

function accountPage(params: URLSearchParams) {
  const hidden = [...params]
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${attribute(key)}" value="${attribute(value)}">`,
    )
    .join('')
  return new Response(
    `<!doctype html><title>Fake Google</title>
<form action="/auth/approve">${hidden}
<label>Email <input name="email" type="email"></label>
<label>Name <input name="name"></label>
<label>Picture <input name="picture"></label>
<button>Continue</button> <button name="error" value="access_denied" formnovalidate>Cancel</button>
</form>`,
    { headers: { 'Content-Type': 'text/html' } },
  )
}

function approve(params: URLSearchParams) {
  const get = (key: string) => params.get(key) ?? ''
  const back = new URL(get('redirect_uri'))
  back.searchParams.set('state', get('state'))
  if (get('error')) back.searchParams.set('error', get('error'))
  else {
    const grant = { email: get('email'), name: get('name'), picture: get('picture') }
    const checks = { nonce: get('nonce'), challenge: get('code_challenge') }
    back.searchParams.set('code', encode({ ...grant, ...checks }))
  }
  return Response.redirect(back.toString(), 302)
}

async function token(req: Request) {
  const body = new URLSearchParams(await req.text())
  const grant = decode(body.get('code') ?? '')
  if ((await sha256(body.get('code_verifier') ?? '')) !== grant.challenge) {
    return Response.json({ error: 'invalid_grant' }, { status: 400 })
  }
  const { email, name, picture, nonce } = grant
  const idToken = await new SignJWT({ email, email_verified: true, name, picture, nonce })
    .setProtectedHeader({ alg: 'RS256', kid: KID })
    .setIssuer(issuer)
    .setAudience(body.get('client_id') ?? '')
    .setSubject(email)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey)
  return Response.json({ id_token: idToken })
}

Bun.serve({
  port,
  hostname: 'localhost',
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/auth') return accountPage(url.searchParams)
    if (url.pathname === '/auth/approve') return approve(url.searchParams)
    if (url.pathname === '/token') return token(req)
    if (url.pathname === '/certs') {
      const jwk = await exportJWK(publicKey)
      return Response.json({ keys: [{ ...jwk, kid: KID, alg: 'RS256', use: 'sig' }] })
    }
    return new Response('ok')
  },
})
