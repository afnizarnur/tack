import { pageTags } from '@tack/shared/page-tags'
import type { Context } from 'hono'
import { html, raw } from 'hono/html'
import type { Env } from '../env'
import { newSecret } from './ids'

export type Ctx = Context<{ Bindings: Env }>
export type Html = ReturnType<typeof html>
export type Page = {
  title: string
  /** For a page people send to each other: what its link shows in a chat. */
  summary?: string
  body: Html
  status?: 200 | 400 | 403 | 404 | 500
  form?: true
  script?: true
  /** Pressing the button twice would lose what the first press gives. */
  pressOnce?: true
  /** The page shows something once, so its links must not leave it. */
  once?: true
  /** For a page that is a tool and not part of the site: its own top and style. */
  app?: { style: string; top: Html }
}

// The private pages have the top, the end, the colours and the states of the site. This is the rest.
const STYLE = `*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--sheet);color:var(--text-2);font:1.0625rem/1.6 var(--sans);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
[hidden]{display:none!important}
.field a{text-decoration:none;color:inherit}
header a{font-weight:500}
.logo{font-weight:800}
.top{padding-block:clamp(28px,4vw,56px) clamp(36px,4vw,56px)}
h1,h2,h3{margin:0;color:var(--ink);font-family:var(--title);font-weight:800;letter-spacing:-.03em;text-wrap:balance;overflow-wrap:anywhere}
h1{color:inherit;font-size:clamp(2.25rem,1.6rem + 2.8vw,3.75rem);line-height:1;letter-spacing:-.035em}
h2{margin:44px 0 8px;font-size:1.5rem;line-height:1.2}
main{padding-block:clamp(32px,4.4vw,56px) clamp(64px,8vw,112px)}
.text{max-width:42rem}
.text>:first-child{margin-top:0}
p{margin:0 0 14px;text-wrap:pretty;overflow-wrap:anywhere}
strong{color:var(--text);font-weight:600}
main a:not(.btn),.fine-print a{color:var(--ink);font-weight:600;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 32%,transparent);text-decoration-thickness:1.5px;text-underline-offset:.26em}
main a:not(.btn):hover{text-decoration-color:currentColor}
code{padding:0 6px;border-radius:6px;background:var(--soft);color:var(--ink);font:.875em/1.5 var(--mono);overflow-wrap:anywhere}
pre{margin:14px 0 12px;padding:18px 20px;border-radius:16px;background:var(--deep);color:var(--on-deep);font:.875rem/1.7 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere}
button{font:inherit;cursor:pointer}
.btn,.main,button[data-copy]{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 18px;border:1.5px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);font:600 .9375rem/1 var(--sans);text-decoration:none;white-space:nowrap}
.main,.btn.main{min-height:48px;margin:8px 0 12px;padding:0 24px;border-color:transparent;background:var(--button);color:var(--button-text);font-size:1rem}
.links{margin-block:0}
@media (hover:hover){.btn:not(.main):hover,button[data-copy]:hover{background:var(--tint)}.main:hover{background:color-mix(in srgb,var(--button) 88%,var(--ink))}}
@media (prefers-reduced-motion:no-preference){.main:active,button[data-copy]:active{scale:.97}}`

const COPY = `const status = document.getElementById('status')
for (const button of document.querySelectorAll('button[data-copy],button[data-copy-text]')) {
  const block = document.getElementById(button.dataset.copy)
  const icon = button.querySelector('.icon')
  const label = button.textContent
  button.hidden = false
  button.addEventListener('click', async () => {
    let result = 'Copied'
    try {
      await navigator.clipboard.writeText(block ? block.textContent : button.dataset.copyText)
    } catch {
      if (block) getSelection().selectAllChildren(block)
      result = block ? 'Selected, now copy it' : "Couldn't copy"
    }
    if (icon) button.dataset.said = result
    else button.textContent = result
    status.textContent = result
    setTimeout(() => {
      if (icon) delete button.dataset.said
      else button.textContent = label
      status.textContent = ''
    }, 2500)
  })
}
const toast = document.getElementById('toast')
if (toast) {
  history.replaceState(null, '', location.pathname)
  setTimeout(() => {
    status.textContent = toast.textContent
  }, 300)
}`

const PRESS_ONCE = `let pressed = false
document.addEventListener('submit', (event) => {
  if (pressed) event.preventDefault()
  pressed = true
})
addEventListener('pageshow', () => {
  pressed = false
})`

export const originOf = (c: Ctx) => new URL(c.req.url).origin

const NEW_TAB = ' target="_blank" rel="noopener"'

// Leaving the page that shows the token would lose it, so its links open a new tab.
const footerLink = (href: string, label: string, newTab?: boolean) =>
  newTab
    ? html`<a href="${href}" target="_blank" rel="noopener">${label}<span class="unseen"> (new tab)</span></a>`
    : html`<a href="${href}">${label}</a>`

export function page(
  c: Ctx,
  { title, summary, body, status = 200, form, script, pressOnce, once, app }: Page,
) {
  const nonce = newSecret()
  const links = html`<li>${footerLink('/docs/setup', 'Setup guide', once)}</li><li>${footerLink('/privacy', 'Privacy', once)}</li><li>${footerLink('/terms', 'Terms', once)}</li>`
  c.header(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action ${form ? "'self'" : "'none'"}`,
  )
  return c.html(
    html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${raw(pageTags({ title, summary, site: originOf(c) }))}
<script nonce="${nonce}" src="/pin.js"></script>
<link rel="stylesheet" href="/look.css">
${
  app
    ? html`<style nonce="${nonce}">${raw(app.style)}</style>`
    : html`<link rel="stylesheet" href="/frame.css">
<link rel="stylesheet" href="/texture.css">
<style nonce="${nonce}">${raw(STYLE)}</style>
<link rel="stylesheet" href="/states.css">`
}
</head>
<body>
${
  app
    ? html`${app.top}
<main class="wrap">${body}</main>
<footer><ul class="links">${links}</ul></footer>`
    : html`<div class="field">
<header class="wrap">
<a class="logo" href="/"${once ? raw(NEW_TAB) : ''}><span class="logo-mark" aria-hidden="true"></span>Tack</a>
<nav aria-label="Main"><a href="/docs"${once ? raw(NEW_TAB) : ''}>Docs</a></nav>
</header>
<div class="wrap top"><h1>${title}</h1></div>
</div>
<main class="wrap"><div class="text">
${body}
</div></main>
<footer class="field"><div class="wrap"><ul class="links">${links}</ul></div>
<div class="word" aria-hidden="true">Tack</div></footer>`
}
${script ? html`<script nonce="${nonce}">${raw(COPY)}</script>` : ''}${pressOnce ? html`<script nonce="${nonce}">${raw(PRESS_ONCE)}</script>` : ''}
</body>
</html>`,
    status,
  )
}

export const day = (time: number) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(time)

export const block = (id: string, label: string, text: string) =>
  html`<pre id="${id}" tabindex="0" role="group" aria-label="${label}">${text}</pre>
<button type="button" data-copy="${id}" hidden>Copy ${label}</button>`

// Our no-referrer policy makes browsers send "Origin: null" with the form, so the browser's own
// Sec-Fetch-Site header has to tell our page from another site.
export function sentFromHere(c: Ctx): boolean {
  const origin = c.req.header('Origin')
  if (origin === 'null') return c.req.header('Sec-Fetch-Site') === 'same-origin'
  return origin === originOf(c)
}
