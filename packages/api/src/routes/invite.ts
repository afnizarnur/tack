import { type Context, Hono } from 'hono'
import { html, raw } from 'hono/html'
import type { Env } from '../env'
import { newSecret } from '../lib/ids'
import { privatePage } from '../middleware/private-page'
import { acceptInvite, findInvite } from '../services/invites'

type Ctx = Context<{ Bindings: Env }>
type Html = ReturnType<typeof html>
type Page = {
  title: string
  body: Html
  status?: 200 | 403 | 404 | 500
  form?: true
  script?: true
}

const CODE = /^[0-9a-f]{48}$/

const STYLE = `:root{color-scheme:light dark;--bg:light-dark(#fff,#161618);--text:light-dark(#161618,#ececee);--text-2:light-dark(#4b4c52,#b4b5ba);--line:light-dark(#8a8b91,#7c7d84);--block:light-dark(#f4f4f5,#222225)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text-2);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif}
main{max-width:600px;margin:0 auto;padding:clamp(40px,10vw,96px) 20px}
h1,h2{color:var(--text);font-weight:500;letter-spacing:-.01em;text-wrap:balance}
h1{margin:0 0 12px;font-size:28px;line-height:1.25}
h2{margin:40px 0 8px;font-size:18px;line-height:1.4}
p{margin:0 0 12px;text-wrap:pretty;overflow-wrap:anywhere}
strong{color:var(--text);font-weight:500}
a{color:var(--text);text-underline-offset:3px}
pre{margin:0 0 12px;padding:12px 14px;border-radius:8px;background:var(--block);color:var(--text);font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
button{min-height:44px;padding:0 18px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text);font:inherit;font-weight:500;cursor:pointer}
.main{margin:12px 0 16px;border-color:var(--text);background:var(--text);color:var(--bg)}
:focus-visible{outline:2px solid var(--text);outline-offset:3px}
footer{margin-top:48px;font-size:14px}
footer a{margin-right:16px}
[hidden]{display:none}`

const COPY = `const status = document.getElementById('status')
for (const button of document.querySelectorAll('button[data-copy]')) {
  const block = document.getElementById(button.dataset.copy)
  const label = button.textContent
  button.hidden = false
  button.addEventListener('click', async () => {
    let result = 'Copied'
    try {
      await navigator.clipboard.writeText(block.textContent)
    } catch {
      getSelection().selectAllChildren(block)
      result = 'Selected, now copy it'
    }
    button.textContent = result
    status.textContent = result
    setTimeout(() => {
      button.textContent = label
      status.textContent = ''
    }, 2500)
  })
}`

const originOf = (c: Ctx) => new URL(c.req.url).origin

// Leaving the page that shows the token would lose it, so its links open a new tab.
const footerLink = (href: string, label: string, newTab?: boolean) =>
  newTab
    ? html`<a href="${href}" target="_blank" rel="noopener">${label} (new tab)</a>`
    : html`<a href="${href}">${label}</a>`

function page(c: Ctx, { title, body, status = 200, form, script }: Page) {
  const nonce = newSecret()
  c.header(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action ${form ? "'self'" : "'none'"}`,
  )
  return c.html(
    html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · Tack</title>
<style nonce="${nonce}">${raw(STYLE)}</style>
</head>
<body>
<main>
<h1>${title}</h1>
${body}
<footer>${footerLink('/docs/setup', 'Setup guide', script)}${footerLink('/privacy', 'Privacy', script)}</footer>
</main>
${script ? html`<script nonce="${nonce}">${raw(COPY)}</script>` : ''}
</body>
</html>`,
    status,
  )
}

const badLink = (c: Ctx) =>
  page(c, {
    title: "This invite link doesn't work",
    status: 404,
    body: html`<p>It may have been used already, or it may be too old. Check that you opened the whole link, or ask the person who sent it for a new one.</p>`,
  })

const day = (time: number) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(time)

const block = (id: string, label: string, text: string) =>
  html`<pre id="${id}" tabindex="0" role="group" aria-label="${label}">${text}</pre>
<button type="button" data-copy="${id}" hidden>Copy ${label}</button>`

const setupPrompt = (origin: string) =>
  `Set up Tack in this app. Create a Tack project for it with its preview and production addresses. Put the script tag early in <head>. Follow ${origin}/docs/setup.md. Then give me the review link.`

const connect = (origin: string, token: string) =>
  `claude mcp add --transport http tack ${origin}/mcp --header "Authorization: Bearer ${token}"`

const COPY_NOW = html`<p><strong>Copy your token before you leave.</strong> This page shows it once, and reloading won't bring it back.</p>`

const renewed = (c: Ctx, token: string) =>
  page(c, {
    title: 'Your new token is ready',
    script: true,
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

const accepted = (c: Ctx, { email, token }: { email: string; token: string }) => {
  const origin = originOf(c)
  return page(c, {
    title: 'Your space is ready',
    script: true,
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
<h2>4. Become the owner</h2>
<p>Open the review link your assistant gives you. On your prototype, sign in with Google as <strong>${email}</strong>. That makes you the owner of your space.</p>
<p id="status" role="status"></p>`,
  })
}

// Our no-referrer policy makes browsers send "Origin: null" with the form, so the browser's own
// Sec-Fetch-Site header has to tell our page from another site.
function sentFromHere(c: Ctx): boolean {
  const origin = c.req.header('Origin')
  if (origin === 'null') return c.req.header('Sec-Fetch-Site') === 'same-origin'
  return origin === originOf(c)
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
      form: true,
      body: html`<p>Hi ${invite.name}. This gives you a new token for the space you already have. Your projects and comments stay as they are.</p>
<p>Your old token stops working when you press the button. You'll see the new one once, so open this on the computer you work on.</p>
<form method="post"><button class="main">Get a new token</button></form>
<p>The link works once, until ${day(invite.expiresAt)}.</p>`,
    })
  }
  return page(c, {
    title: "You're invited to Tack",
    form: true,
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
