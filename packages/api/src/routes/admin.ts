import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { html } from 'hono/html'
import type { Env } from '../env'
import { loggable, ServiceError } from '../lib/errors'
import {
  type AdminNotice,
  adminUrl,
  dropHostSession,
  hostSessionKey,
  keepHostSession,
} from '../lib/host-cookie'
import { type Ctx, originOf, type Page, page, sentFromHere } from '../lib/page'
import { reviewerMode } from '../lib/reviewers'
import { privatePage } from '../middleware/private-page'
import { isOpenAdminLink } from '../services/admin-links'
import { missingSettings } from '../services/google'
import { findHost, signInWithLink } from '../services/host'
import { createInvite, createTokenLink, pauseSpace, revokeInvite } from '../services/invites'
import { findNewVersion } from '../services/new-version'
import { getPeople, getPrototypes } from '../services/overview'
import { endSession } from '../services/sessions'
import { adminBody, app, smallBody } from './admin-view'

const NOTICES = new Map<string, string>(
  Object.entries({
    cancelled: 'Sign-in was cancelled.',
    failed: "Sign-in didn't finish. Try again.",
    'not-host':
      'That Google account does not run this Tack. Sign in with the owner email you gave during setup.',
    'signed-out': "You're signed out.",
    'signed-out-first': 'You were signed out, so nothing changed. Open the page again and retry.',
    'invite-cancelled': 'That link no longer works.',
    'token-ended': 'Their token no longer works. A new token link lets them back in.',
    paused: 'Their space is paused. Open prototypes follow within a minute.',
    resumed: 'Their space is back on.',
  } satisfies Record<AdminNotice, string>),
)

const noticeText = (c: Ctx) => NOTICES.get(c.req.query('notice') ?? '')

function notice(c: Ctx) {
  const text = noticeText(c)
  return text ? html`<p class="notice" role="status">${text}</p>` : ''
}

/** What a press on the page did. It leaves by itself, and the page's script says it to screen readers. */
function toast(c: Ctx) {
  const text = noticeText(c)
  // A failed notice is left over in the address when someone goes back after signing in.
  return text && c.req.query('notice') !== 'failed'
    ? html`<p id="toast" class="toast">${text}</p>`
    : ''
}

/** Everything but the list: one box in the middle. */
const small = (c: Ctx, options: Page) =>
  page(c, { ...options, app: app(), body: smallBody(options.title, options.body) })

function signInPage(c: Ctx) {
  return small(c, {
    title: 'Your Tack',
    body:
      missingSettings(c.env).length > 0
        ? html`${notice(c)}
<p>This page opens with a link that works once. Ask your assistant for an admin link, or run <code>bun run admin-link --remote</code> in your Tack folder.</p>`
        : html`${notice(c)}
<p>For the person who runs this Tack. Sign in to see your prototypes and the people you invited.</p>
<a class="btn main" href="/auth/google/admin">Sign in with Google</a>
<p class="small">Or ask your assistant for an admin link.</p>`,
  })
}

const problem = (c: Ctx, title: string, text: string, status: 400 | 403 | 404 | 500) =>
  small(c, {
    title,
    status,
    body: html`<p>${text}</p><p><a href="/admin">Back to your Tack</a></p>`,
  })

const linkPage = (c: Ctx, name: string, code: string, tokenLink: boolean) =>
  small(c, {
    title: `${tokenLink ? 'New token link' : 'Invite link'} for ${name}`,
    script: true,
    once: true,
    body: html`<p>Send it to ${name} privately, because anyone who has it can use it. It works once, for 7 days.</p>
<div class="give"><pre id="link" tabindex="0" role="group" aria-label="link">${originOf(c)}/invite/${code}</pre><button type="button" class="btn main" data-copy="link" hidden>Copy link</button></div>
<p class="once"><strong>Copy it before you leave.</strong> This page shows the link only now.</p>
<a class="btn" href="/admin">Back to your Tack</a>
<p id="status" role="status" class="unseen"></p>`,
  })

const signedInHost = (c: Ctx) => findHost(c.env, hostSessionKey(c), originOf(c))

const pressedHere = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (!sentFromHere(c)) {
    return problem(
      c,
      "That didn't come from this page",
      'Nothing was changed. Go back and press the button there.',
      403,
    )
  }
  await next()
})

/** For everything that changes something. Goes after `pressedHere`. */
const hostOnly = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (!(await signedInHost(c))) return c.redirect(adminUrl('signed-out-first'), 303)
  await next()
})

export const adminRoutes = new Hono<{ Bindings: Env }>()

// Named one by one, because the token routes also live under /admin.
for (const path of ['/', '/open/:code', '/sign-out', '/invites', '/invites/:id/:action']) {
  adminRoutes.use(path, privatePage)
}

adminRoutes.get('/', async (c) => {
  const host = await signedInHost(c)
  if (!host) return signInPage(c)
  const [prototypes, others, newVersion] = await Promise.all([
    getPrototypes(c.env),
    getPeople(c.env),
    findNewVersion(c.env),
  ])
  return page(c, {
    title: 'Your prototypes',
    form: true,
    script: true,
    app: app(host),
    body: html`${adminBody({
      prototypes,
      ...others,
      newVersion,
      origin: originOf(c),
      forGuests: reviewerMode(c.env) === 'guests',
    })}${toast(c)}`,
  })
})

const badLink = (c: Ctx) =>
  small(c, {
    title: "This link doesn't work",
    status: 404,
    body: html`<p>It may have been used already, or it is older than 15 minutes. Ask your assistant for a new admin link, or run <code>bun run admin-link --remote</code> in your Tack folder.</p>`,
  })

// Opening the link only shows a button, so a chat app that looks at links cannot use it up.
adminRoutes.get('/open/:code', async (c) => {
  if (!(await isOpenAdminLink(c.env, c.req.param('code')))) {
    return (await signedInHost(c)) ? c.redirect(adminUrl(), 303) : badLink(c)
  }
  return small(c, {
    title: 'Open your admin page',
    form: true,
    pressOnce: true,
    body: html`<p>This link works once. Use it on the computer you want to stay signed in on for 7 days.</p>
<form method="post"><button class="btn main">Open your admin page</button></form>`,
  })
})

adminRoutes.post('/open/:code', pressedHere, async (c) => {
  const key = await signInWithLink(c.env, c.req.param('code'), originOf(c))
  if (key) keepHostSession(c, key)
  else if (!(await signedInHost(c))) return badLink(c)
  return c.redirect(adminUrl(), 303)
})

// Where a page or an answer to a press lives. Opened as an address, there is nothing to show.
for (const path of ['/sign-out', '/invites', '/invites/:id/:action']) {
  adminRoutes.get(path, (c) => c.redirect(adminUrl()))
}

adminRoutes.post('/sign-out', pressedHere, async (c) => {
  await endSession(c.env, hostSessionKey(c))
  dropHostSession(c)
  return c.redirect(adminUrl('signed-out'), 303)
})

adminRoutes.post('/invites', pressedHere, hostOnly, async (c) => {
  const form = await c.req.formData()
  const field = (name: string) => String(form.get(name) ?? '')
  const made = await createInvite(c.env, { name: field('name'), email: field('email') })
  return linkPage(c, made.invite.name, made.code, false)
})

adminRoutes.post('/invites/:id/:action', pressedHere, hostOnly, async (c) => {
  const { id, action } = c.req.param()
  const back = (notice: AdminNotice) => c.redirect(adminUrl(notice), 303)
  switch (action) {
    case 'token-link': {
      const made = await createTokenLink(c.env, id)
      return linkPage(c, made.invite.name, made.code, true)
    }
    case 'pause':
      await pauseSpace(c.env, id, true)
      return back('paused')
    case 'resume':
      await pauseSpace(c.env, id, false)
      return back('resumed')
    case 'end-token':
      await revokeInvite(c.env, id)
      return back('token-ended')
    case 'cancel': {
      // Someone may have accepted it since this page was opened.
      const { wasAccepted } = await revokeInvite(c.env, id)
      return back(wasAccepted ? 'token-ended' : 'invite-cancelled')
    }
    default:
      return problem(c, 'Nothing here', 'This address does not do anything.', 404)
  }
})

adminRoutes.onError((error, c) => {
  if (error instanceof ServiceError) {
    return error.code === 'invalid_input'
      ? problem(c, "That invite didn't work", 'Check the name and the email, then try again.', 400)
      : problem(c, "That's no longer there", 'Nothing was changed.', 404)
  }
  // The logs of a Worker keep the address of the request, and this one holds the code.
  if (!c.req.path.startsWith('/admin/open/')) console.error(loggable(error))
  return problem(c, 'Something went wrong', 'Wait a minute, then try again.', 500)
})
