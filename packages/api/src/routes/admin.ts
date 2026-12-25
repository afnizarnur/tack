import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { html } from 'hono/html'
import type { Env } from '../env'
import { loggable } from '../lib/errors'
import { type AdminNotice, adminUrl, dropHostSession, hostSessionKey } from '../lib/host-cookie'
import { type Ctx, originOf, page, sentFromHere } from '../lib/page'
import { privatePage } from '../middleware/private-page'
import { missingSettings } from '../services/google'
import { findHost } from '../services/host'
import { getPrototypes } from '../services/overview'
import { endSession } from '../services/sessions'
import { ADMIN_STYLE, adminBody, bar } from './admin-view'

const NOTICES = new Map<string, string>(
  Object.entries({
    cancelled: 'Sign-in was cancelled.',
    failed: "Sign-in didn't finish. Try again.",
    'not-host':
      'That Google account does not run this Tack. Sign in with the owner email you gave during setup.',
    'signed-out': "You're signed out.",
  } satisfies Record<AdminNotice, string>),
)

function notice(c: Ctx) {
  const text = NOTICES.get(c.req.query('notice') ?? '')
  return text ? html`<p class="notice" role="status">${text}</p>` : ''
}

function signInPage(c: Ctx) {
  return page(c, {
    title: 'Your Tack',
    style: ADMIN_STYLE,
    top: bar(),
    body:
      missingSettings(c.env).length > 0
        ? html`<p>This page opens with a Google sign-in, which is not set up on this Tack yet.</p>
<p>If you run it, do <code>bun run setup</code> again and say yes to Google sign-in. <a href="/docs/self-hosting#google-sign-in">See the steps</a>.</p>`
        : html`${notice(c)}
<p>For the person who runs this Tack. Sign in to see your prototypes and the people you invited.</p>
<a class="btn main" href="/auth/google/admin">Sign in with Google</a>`,
  })
}

const problem = (c: Ctx, title: string, text: string, status: 403 | 500) =>
  page(c, {
    title,
    status,
    style: ADMIN_STYLE,
    top: bar(),
    body: html`<p>${text}</p><p><a href="/admin">Back to your Tack</a></p>`,
  })

const signedInHost = (c: Ctx) => findHost(c.env, hostSessionKey(c), originOf(c))

/** For everything that changes something: pressed on our own page, by the host. */
export const hostOnly = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (!sentFromHere(c)) {
    return problem(
      c,
      "That didn't come from this page",
      'Nothing was changed. Go back and press the button there.',
      403,
    )
  }
  if (!(await signedInHost(c))) return c.redirect(adminUrl(), 303)
  await next()
})

export const adminRoutes = new Hono<{ Bindings: Env }>()

// Named one by one, because the token routes also live under /admin.
for (const path of ['/', '/sign-out']) adminRoutes.use(path, privatePage)

adminRoutes.get('/', async (c) => {
  const host = await signedInHost(c)
  if (!host) return signInPage(c)
  return page(c, {
    title: 'Your prototypes',
    form: true,
    script: true,
    style: ADMIN_STYLE,
    top: html`${bar(host)}${notice(c)}`,
    body: adminBody({ prototypes: await getPrototypes(c.env), origin: originOf(c) }),
  })
})

adminRoutes.post('/sign-out', hostOnly, async (c) => {
  await endSession(c.env, hostSessionKey(c))
  dropHostSession(c)
  return c.redirect(adminUrl('signed-out'), 303)
})

adminRoutes.onError((error, c) => {
  console.error(loggable(error))
  return problem(c, 'Something went wrong', 'Wait a minute, then try again.', 500)
})
