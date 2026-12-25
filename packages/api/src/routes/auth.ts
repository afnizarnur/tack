import { originAllowed } from '@tack/shared'
import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { Env } from '../env'
import { loggable } from '../lib/errors'
import { type AdminNotice, adminUrl, keepHostSession } from '../lib/host-cookie'
import { newSecret } from '../lib/ids'
import { reviewerMode } from '../lib/reviewers'
import { privatePage } from '../middleware/private-page'
import { googleUrl, missingSettings, profileFromCode } from '../services/google'
import { ADMIN_PAGE, signInHost } from '../services/host'
import { getProjectByKey } from '../services/projects'
import {
  createAuthRequest,
  issueCode,
  REQUEST_SECONDS,
  spendAuthRequest,
} from '../services/sessions'
import { signInUser } from '../services/users'
import { isPaused } from '../services/workspaces'

type Message =
  | { type: 'tack:signed-in'; code: string }
  | { type: 'tack:sign-in-failed'; reason: 'cancelled' | 'failed' }

type Ctx = Context<{ Bindings: Env }>

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const STATE = /^([0-9a-f-]{36})\.[A-Za-z0-9_-]{43}(\.admin)?$/
// Says where to go back to when the request itself is gone.
const ADMIN_STATE = '.admin'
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

function logFailure(error: unknown) {
  const cause = loggable(error)
  console.error('google sign-in failed:', cause instanceof Error ? cause.message : 'unknown')
}

export const authRoutes = new Hono<{ Bindings: Env }>()

authRoutes.use('*', privatePage)

authRoutes.get('/google/start', async (c) => {
  if (reviewerMode(c.env) === 'guests') {
    return page(
      c,
      'On this Tack, people comment with just a name. Close this window and reload the page.',
      403,
    )
  }
  const missing = missingSettings(c.env)
  if (missing.length > 0) {
    return page(c, `Sign-in isn't set up on this Tack yet. Missing: ${missing.join(', ')}.`, 503)
  }
  const { key = '', origin = '', challenge = '' } = c.req.query()
  if (!CHALLENGE.test(challenge)) return page(c, TRY_AGAIN, 400)
  const project = key ? await getProjectByKey(c.env, key) : null
  if (!project) return page(c, "This prototype isn't connected to Tack.", 404)
  if (await isPaused(c.env, project.workspaceId)) {
    return page(c, 'Comments on this prototype are paused.', 403)
  }
  const exact = URL.canParse(origin) && new URL(origin).origin === origin
  if (!exact || !originAllowed(origin, project.allowedOrigins)) {
    return page(
      c,
      "This address isn't on the project's list. Ask the project owner to add it.",
      403,
    )
  }

  return toGoogle(c, { projectId: project.id, origin, challenge })
})

// The host's own page. There is no window to hand a code back to, so the challenge stays empty.
authRoutes.get('/google/admin', (c) => {
  if (missingSettings(c.env).length > 0) return c.redirect('/admin')
  return toGoogle(
    c,
    { projectId: ADMIN_PAGE, origin: new URL(c.req.url).origin, challenge: '' },
    ADMIN_STATE,
  )
})

async function toGoogle(
  c: Ctx,
  input: { projectId: string; origin: string; challenge: string },
  stateEnd?: string,
) {
  const request = await createAuthRequest(c.env, input, stateEnd)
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
}

authRoutes.get('/google/callback', async (c) => {
  const { state = '', code = '', error } = c.req.query()
  const requestId = STATE.exec(state)?.[1]
  const cookieSecret = requestId && getCookie(c, cookieName(requestId))
  const request = cookieSecret ? await spendAuthRequest(c.env, state, cookieSecret) : null
  if (!request || !cookieSecret) {
    return state.endsWith(ADMIN_STATE) ? c.redirect(adminUrl('failed')) : page(c, TRY_AGAIN, 400)
  }

  const grant = { code, redirectUri: redirectUri(c), nonce: request.nonce, verifier: cookieSecret }
  if (request.projectId === ADMIN_PAGE) {
    const back = (notice?: AdminNotice) => c.redirect(adminUrl(notice))
    if (error === 'access_denied') return back('cancelled')
    try {
      const key = await signInHost(
        c.env,
        await profileFromCode(c.env, grant),
        new URL(c.req.url).origin,
      )
      if (!key) return back('not-host')
      keepHostSession(c, key)
      return back()
    } catch (e) {
      logFailure(e)
      return back('failed')
    }
  }

  const send = (text: string, message: Message) =>
    page(c, text, 200, { origin: request.origin, message })

  if (error === 'access_denied') {
    return send('Sign-in was cancelled. You can close this window.', {
      type: 'tack:sign-in-failed',
      reason: 'cancelled',
    })
  }
  try {
    const user = await signInUser(c.env, await profileFromCode(c.env, grant))
    return send("You're signed in. You can close this window.", {
      type: 'tack:signed-in',
      code: await issueCode(c.env, request.id, user.id),
    })
  } catch (e) {
    logFailure(e)
    return send(TRY_AGAIN, { type: 'tack:sign-in-failed', reason: 'failed' })
  }
})
