import { pageTags } from '@tack/shared/page-tags'
import type { Context } from 'hono'
import { html, raw } from 'hono/html'
import type { Env } from '../env'
import { newSecret } from './ids'

export type Ctx = Context<{ Bindings: Env }>
export type Html = ReturnType<typeof html>
type Page = {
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
  /** Added after the shared style. */
  style?: string
  /** Goes above the title. */
  top?: Html
}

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
for (const button of document.querySelectorAll('button[data-copy],button[data-copy-text]')) {
  const block = document.getElementById(button.dataset.copy)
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
    button.textContent = result
    status.textContent = result
    setTimeout(() => {
      button.textContent = label
      status.textContent = ''
    }, 2500)
  })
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

// Leaving the page that shows the token would lose it, so its links open a new tab.
const footerLink = (href: string, label: string, newTab?: boolean) =>
  newTab
    ? html`<a href="${href}" target="_blank" rel="noopener">${label} (new tab)</a>`
    : html`<a href="${href}">${label}</a>`

export function page(
  c: Ctx,
  { title, summary, body, status = 200, form, script, pressOnce, once, style = '', top }: Page,
) {
  const nonce = newSecret()
  c.header(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action ${form ? "'self'" : "'none'"}`,
  )
  return c.html(
    html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${raw(pageTags({ title, summary, site: originOf(c) }))}
<style nonce="${nonce}">${raw(STYLE + style)}</style>
</head>
<body>
<main>
${top ?? ''}
<h1>${title}</h1>
${body}
<footer>${footerLink('/docs/setup', 'Setup guide', once)}${footerLink('/privacy', 'Privacy', once)}</footer>
</main>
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
