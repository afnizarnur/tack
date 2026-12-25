import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { html } from 'hono/html'
import type { Env } from '../env'
import { loggable } from '../lib/errors'
import { type AdminNotice, adminUrl, dropHostSession, hostSessionKey } from '../lib/host-cookie'
import { type Ctx, originOf, page, sentFromHere } from '../lib/page'
import { privatePage } from '../middleware/private-page'
import { missingSettings } from '../services/google'
import { findHost, type Host } from '../services/host'
import { endSession } from '../services/sessions'

const STYLE = `
main{padding-top:24px}
form{margin:0}
.bar{display:flex;align-items:center;gap:16px;margin-bottom:40px;font-size:15px}
.logo{display:inline-flex;align-items:center;gap:10px;min-height:36px;margin-right:auto;font-weight:600;text-decoration:none}
.logo span{width:18px;height:18px;border-radius:999px 999px 999px 3px;background:var(--text)}
.quiet{min-height:36px;padding:0;border:0;background:none;color:var(--text-2);font-weight:400}
.quiet:hover{color:var(--text);text-decoration:underline;text-underline-offset:3px}
.button{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:8px;font-weight:500;text-decoration:none}
.notice{padding:12px 14px;border-radius:8px;background:var(--block);color:var(--text)}`

const NOTICES = new Map<string, string>(
  Object.entries({
    cancelled: 'Sign-in was cancelled.',
    failed: "Sign-in didn't finish. Try again.",
    'not-host':
      'That Google account does not run this Tack. Sign in with the owner email you gave during setup.',
    'signed-out': "You're signed out.",
  } satisfies Record<AdminNotice, string>),
)

const bar = (host?: Host) =>
  html`<div class="bar"><a class="logo" href="/"><span aria-hidden="true"></span>Tack</a>${
    host
      ? html`<span>${host.name}</span><form method="post" action="/admin/sign-out"><button class="quiet">Sign out</button></form>`
      : ''
  }</div>`

function notice(c: Ctx) {
  const text = NOTICES.get(c.req.query('notice') ?? '')
  return text ? html`<p class="notice" role="status">${text}</p>` : ''
}

function signInPage(c: Ctx) {
  return page(c, {
    title: 'Your Tack',
    style: STYLE,
    top: bar(),
    body:
      missingSettings(c.env).length > 0
        ? html`<p>This page opens with a Google sign-in, which is not set up on this Tack yet.</p>
<p>If you run it, do <code>bun run setup</code> again and say yes to Google sign-in. <a href="/docs/self-hosting#google-sign-in">See the steps</a>.</p>`
        : html`${notice(c)}
<p>For the person who runs this Tack. Sign in to see your prototypes and the people you invited.</p>
<a class="button main" href="/auth/google/admin">Sign in with Google</a>`,
  })
}

const problem = (c: Ctx, title: string, text: string, status: 403 | 500) =>
  page(c, {
    title,
    status,
    style: STYLE,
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
    style: STYLE,
    top: bar(host),
    body: html``,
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
