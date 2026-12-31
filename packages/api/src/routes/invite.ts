import { Hono } from 'hono'
import { html } from 'hono/html'
import type { Env } from '../env'
import { block, type Ctx, day, originOf, page, sentFromHere } from '../lib/page'
import { reviewerMode } from '../lib/reviewers'
import { privatePage } from '../middleware/private-page'
import { acceptInvite, findInvite } from '../services/invites'

const CODE = /^[0-9a-f]{48}$/

const badLink = (c: Ctx) =>
  page(c, {
    title: "This invite link doesn't work",
    status: 404,
    body: html`<p>It may have been used already, or it may be too old. Check that you opened the whole link, or ask the person who sent it for a new one.</p>`,
  })

export const setupPrompt = (origin: string) =>
  `Set up Tack in this app. Create a Tack project for it with its preview and production addresses. Put the script tag early in <head>. Follow ${origin}/docs/setup.md. Then give me the review link.`

const connect = (origin: string, token: string) =>
  `claude mcp add --transport http tack ${origin}/mcp --header "Authorization: Bearer ${token}"`

const COPY_NOW = html`<p><strong>Copy your token before you leave.</strong> This page shows it once, and reloading won't bring it back.</p>`

const renewed = (c: Ctx, token: string) =>
  page(c, {
    title: 'Your new token is ready',
    script: true,
    once: true,
    body: html`${COPY_NOW}
<h2>1. Save your token</h2>
<p>It works like a password for your space. Your projects and comments are still there, and your old token no longer works.</p>
${block('token', 'token', token)}
<h2>2. Remove the old connection</h2>
<p>For Claude Code, open a terminal in your project's folder and run this command. If it says there is nothing to remove, carry on.</p>
${block('remove', 'command to remove', 'claude mcp remove tack')}
<h2>3. Connect again</h2>
<p>Run this command in the same folder. Your new token is already in it.</p>
${block('command', 'command to connect', connect(originOf(c), token))}
<p id="status" role="status"></p>`,
  })

const TRY_IT = html`<h2>4. Try it</h2>
<p>Open the review link your assistant gives you, press C, click something and write. Your assistant can delete comments that should not be there.</p>`

const becomeOwner = (email: string) => html`<h2>4. Become the owner</h2>
<p>Open the review link your assistant gives you. On your prototype, sign in with Google as <strong>${email}</strong>. That makes you the owner of your space.</p>`

const accepted = (c: Ctx, { email, token }: { email: string; token: string }) => {
  const origin = originOf(c)
  return page(c, {
    title: 'Your space is ready',
    script: true,
    once: true,
    body: html`${COPY_NOW}
<h2>1. Save your token</h2>
<p>It works like a password for your space. Keep it private and out of your project's files.</p>
${block('token', 'token', token)}
<h2>2. Connect your coding assistant</h2>
<p>For Claude Code, open a terminal in your project's folder and run this command. Your token is already in it.</p>
${block('command', 'command', connect(origin, token))}
<h2>3. Ask it to add Tack</h2>
<p>Start your assistant in the same folder and paste this message.</p>
${block('prompt', 'message', setupPrompt(origin))}
${reviewerMode(c.env) === 'guests' ? TRY_IT : becomeOwner(email)}
<p id="status" role="status"></p>`,
  })
}

export const inviteRoutes = new Hono<{ Bindings: Env }>()

inviteRoutes.use('*', privatePage)

inviteRoutes.get('/:code', async (c) => {
  const code = c.req.param('code')
  const invite = CODE.test(code) ? await findInvite(c.env, code) : null
  if (!invite) return badLink(c)
  if (invite.tokenLink) {
    return page(c, {
      title: 'Get a new token for Tack',
      summary: 'A private link to a new token. It works once.',
      form: true,
      pressOnce: true,
      body: html`<p>Hi ${invite.name}. This gives you a new token for the space you already have. Your projects and comments stay as they are.</p>
<p>Your old token stops working when you press the button. You'll see the new one once, so open this on the computer you work on.</p>
<form method="post"><button class="main">Get a new token</button></form>
<p>The link works once, until ${day(invite.expiresAt)}.</p>`,
    })
  }
  return page(c, {
    title: "You're invited to Tack",
    summary:
      'Get a private space where people leave comments on your prototype, pinned to the thing they mean.',
    form: true,
    pressOnce: true,
    body: html`<p>Hi ${invite.name}. With Tack, people leave comments on your prototype, pinned to the thing they mean.</p>
<p>Accept to get a private space for your projects, and a token that connects your coding assistant to it. You'll see the token once, so open this on the computer you work on.</p>
<form method="post"><button class="main">Accept invite</button></form>
<p>The link works once, until ${day(invite.expiresAt)}.</p>`,
  })
})

inviteRoutes.post('/:code', async (c) => {
  if (!sentFromHere(c)) {
    return page(c, {
      title: "We couldn't open your link",
      status: 403,
      body: html`<p>Open your link again in an up-to-date browser, then press the button.</p>`,
    })
  }
  const code = c.req.param('code')
  const invite = CODE.test(code) ? await acceptInvite(c.env, code) : null
  if (!invite) return badLink(c)
  return invite.tokenLink ? renewed(c, invite.token) : accepted(c, invite)
})

inviteRoutes.all('*', badLink)

// Not logged: the logs of a Worker keep the address of the request, and this one holds the code.
inviteRoutes.onError((_, c) =>
  page(c, {
    title: 'Something went wrong',
    status: 500,
    body: html`<p>Your link still works. Wait a minute, then open the link again.</p>`,
  }),
)
