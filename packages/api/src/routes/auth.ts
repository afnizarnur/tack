import { originAllowed } from '@tack/shared'
import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { Env } from '../env'
import { newSecret } from '../lib/ids'
import { googleUrl, missingSettings, profileFromCode } from '../services/google'
import { getProjectByKey } from '../services/projects'
import {
  createAuthRequest,
  issueCode,
  REQUEST_SECONDS,
  spendAuthRequest,
} from '../services/sessions'
import { signInUser } from '../services/users'

type Message =
  | { type: 'tack:signed-in'; code: string }
  | { type: 'tack:sign-in-failed'; reason: 'cancelled' | 'failed' }

type Ctx = Context<{ Bindings: Env }>

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const STATE = /^([0-9a-f-]{36})\.[A-Za-z0-9_-]{43}$/
const LOST = "Sign-in couldn't reach your prototype. Close this window and try again."
const TRY_AGAIN = "Sign-in didn't finish. Close this window and try again."

const HANDOFF = `const { origin, message } = JSON.parse(document.getElementById('tack-result').textContent)
if (window.opener) {
  window.opener.postMessage(message, origin)
  window.close()
} else {
  document.getElementById('text').textContent = ${JSON.stringify(LOST)}
}`

const cookieName = (requestId: string) => `tack_auth_${requestId}`

const redirectUri = (c: Ctx) => `${new URL(c.req.url).origin}/auth/google/callback`

function page(
  c: Ctx,
  text: string,
  status: 200 | 400 | 403 | 404 | 503,
  result?: { origin: string; message: Message },
) {
  const nonce = newSecret()
  c.header(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
  )
  const data = result && JSON.stringify(result).replaceAll('<', '\\u003c')
  const handoff = data
    ? `<script type="application/json" id="tack-result">${data}</script>
<script nonce="${nonce}">${HANDOFF}</script>`
    : ''
  return c.html(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Sign in to Tack</title>
<style nonce="${nonce}">:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0 24px;text-align:center}</style>
<p id="text">${text}</p>
${handoff}
</html>`,
    status,
  )
}

export const authRoutes = new Hono<{ Bindings: Env }>()

authRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Content-Type-Options', 'nosniff')
  const { success } = await c.env.IP_LIMITER.limit({ key: c.req.header('CF-Connecting-IP') ?? '' })
  if (!success) return c.text('Too many tries. Wait a minute and try again.', 429)
  await next()
})

authRoutes.get('/google/start', async (c) => {
  const missing = missingSettings(c.env)
  if (missing.length > 0) {
    return page(c, `Sign-in isn't set up on this Tack yet. Missing: ${missing.join(', ')}.`, 503)
  }
  const { key = '', origin = '', challenge = '' } = c.req.query()
  if (!CHALLENGE.test(challenge)) return page(c, TRY_AGAIN, 400)
  const project = key ? await getProjectByKey(c.env, key) : null
  if (!project) return page(c, "This prototype isn't connected to Tack.", 404)
  const exact = URL.canParse(origin) && new URL(origin).origin === origin
  if (!exact || !originAllowed(origin, project.allowedOrigins)) {
    return page(
      c,
      "This address isn't on the project's list. Ask the project owner to add it.",
      403,
    )
  }

  const request = await createAuthRequest(c.env, { projectId: project.id, origin, challenge })
  setCookie(c, cookieName(request.id), request.cookieSecret, {
    path: '/auth',
    httpOnly: true,
    sameSite: 'Lax',
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: REQUEST_SECONDS,
  })
  return c.redirect(
    await googleUrl(c.env, {
      redirectUri: redirectUri(c),
      state: request.state,
      nonce: request.nonce,
      verifier: request.cookieSecret,
    }),
  )
})

authRoutes.get('/google/callback', async (c) => {
  const { state = '', code = '', error } = c.req.query()
  const requestId = STATE.exec(state)?.[1]
  const cookieSecret = requestId && getCookie(c, cookieName(requestId))
  const request = cookieSecret ? await spendAuthRequest(c.env, state, cookieSecret) : null
  if (!request || !cookieSecret) return page(c, TRY_AGAIN, 400)

  const send = (text: string, message: Message) =>
    page(c, text, 200, { origin: request.origin, message })

  if (error === 'access_denied') {
    return send('Sign-in was cancelled. You can close this window.', {
      type: 'tack:sign-in-failed',
      reason: 'cancelled',
    })
  }
  try {
    const profile = await profileFromCode(c.env, {
      code,
      redirectUri: redirectUri(c),
      nonce: request.nonce,
      verifier: cookieSecret,
    })
    const user = await signInUser(c.env, profile)
    return send("You're signed in. You can close this window.", {
      type: 'tack:signed-in',
      code: await issueCode(c.env, request.id, user.id),
    })
  } catch (e) {
    console.error('google sign-in failed:', e instanceof Error ? e.message : 'unknown')
    return send(TRY_AGAIN, { type: 'tack:sign-in-failed', reason: 'failed' })
  }
})
