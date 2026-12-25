import { html } from 'hono/html'
import { block, day, type Html } from '../lib/page'
import type { Host } from '../services/host'
import type { Prototype } from '../services/overview'
import { setupPrompt } from './invite'

// Goes after the shared style of the private pages, and takes the colours of the landing page.
export const ADMIN_STYLE = `
:root{--bg:light-dark(#fff,#131315);--text-2:light-dark(#505158,#b0b1b8);--rule:light-dark(#e2e2e5,#303136);--line:light-dark(#8a8b92,#80818a);--block:light-dark(#f4f4f5,#1f1f22)}
body{line-height:1.5;-webkit-font-smoothing:antialiased}
main{max-width:800px;padding-block:20px 64px}
h1{margin:0;font-size:32px;font-weight:600;line-height:1.2;letter-spacing:-.02em}
h3,.name{margin:0;color:var(--text);font-size:16px;font-weight:600;letter-spacing:0;line-height:1.5;overflow-wrap:anywhere}
p{margin:0}
form{margin:0}
.bar{display:flex;align-items:center;gap:16px;margin-bottom:56px;font-size:15px}
.logo{display:inline-flex;align-items:center;gap:10px;min-height:36px;margin-right:auto;font-size:16px;font-weight:600;text-decoration:none}
.logo span{width:18px;height:18px;border-radius:999px 999px 999px 3px;background:var(--text)}
.quiet{min-height:36px;padding:0;border:0;background:none;color:var(--text-2);font-weight:400}
.quiet:hover{color:var(--text);text-decoration:underline;text-underline-offset:3px}
.notice{margin-bottom:32px;padding:12px 14px;border-radius:8px;background:var(--block);color:var(--text)}
.lead{margin-top:4px}
.small{font-size:14px;overflow-wrap:anywhere}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 14px;border:1px solid var(--rule);border-radius:8px;background:var(--bg);color:var(--text);font-size:14px;font-weight:500;text-decoration:none;white-space:nowrap}
.btn:hover{border-color:var(--line)}
.btn.main{min-height:44px;margin:16px 0 0;border-color:var(--text);background:var(--text);color:var(--bg);font-size:16px}
.list{margin-top:20px;border-bottom:1px solid var(--rule)}
.row{display:flex;align-items:center;gap:16px;padding:16px 0;border-top:1px solid var(--rule)}
.grow{flex:1;min-width:0}
.acts{display:flex;flex:none;gap:8px}
.pin{display:grid;flex:none;place-items:center;min-width:32px;height:32px;padding:0 6px;border:1px solid var(--text);border-radius:999px 999px 999px 4px;background:var(--text);color:var(--bg);font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
.pin.none{border-color:var(--rule);background:none;color:var(--text-2);font-weight:400}
.first{margin-top:24px;padding:24px;border-radius:10px;background:var(--block)}
.first pre{margin:12px 0;background:var(--bg)}
.unseen{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (max-width:640px){
h1{font-size:28px}
.bar{margin-bottom:32px}
.btn{min-height:44px}
.proto{flex-wrap:wrap}
.proto .acts{flex-basis:100%;padding-left:48px}
.proto .acts:empty{display:none}
}`

export const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function ago(time: number, now = Date.now()): string {
  const passed = Math.max(0, now - time)
  if (passed < MINUTE) return 'just now'
  if (passed < HOUR) return relative.format(-Math.floor(passed / MINUTE), 'minute')
  if (passed < DAY) return relative.format(-Math.floor(passed / HOUR), 'hour')
  if (passed < 30 * DAY) return relative.format(-Math.floor(passed / DAY), 'day')
  return day(time)
}

const lastComment = (time: number | null) =>
  time === null
    ? 'No comments yet'
    : html`Last comment <time datetime="${new Date(time).toISOString()}">${ago(time)}</time>`

export const bar = (host?: Host) =>
  html`<div class="bar"><a class="logo" href="/"><span aria-hidden="true"></span>Tack</a>${
    host
      ? html`<span class="small">${host.name}</span><form method="post" action="/admin/sign-out"><button class="quiet">Sign out</button></form>`
      : ''
  }</div>`

const pin = (open: number) =>
  html`<span class="pin${open ? '' : ' none'}"><span aria-hidden="true">${open}</span><span class="unseen">${plural(open, 'open comment')}</span></span>`

const shown = (link: string) => {
  const { host, pathname } = new URL(link)
  return pathname === '/' ? host : `${host}${pathname}`
}

function prototypeRow({ name, allowedOrigins, open, lastActivityAt, link }: Prototype) {
  const last = lastComment(lastActivityAt)
  if (!link) {
    const origins = allowedOrigins.join(', ') || 'No address yet'
    return html`<div class="row proto">${pin(open)}<div class="grow"><h2 class="name">${name}</h2><p class="small">${origins}. ${last}. Ask your assistant to save its address.</p></div></div>`
  }
  return html`<div class="row proto">${pin(open)}<div class="grow"><h2 class="name">${name}</h2><p class="small">${shown(link)}. ${last}</p></div>
<div class="acts"><button type="button" class="btn" data-copy-text="${link}" aria-label="Copy link to ${name}" hidden>Copy link</button><a class="btn" href="${link}" target="_blank" rel="noopener noreferrer" aria-label="Open ${name}">Open</a></div></div>`
}

const firstPrototype = (origin: string) =>
  html`<div class="first"><h2 class="name">Add your first prototype</h2>
<p>Open your coding assistant in the prototype's folder and paste this message.</p>
${block('prompt', 'message', setupPrompt(origin))}</div>`

function prototypeList(prototypes: Prototype[]) {
  const total = prototypes.reduce((sum, { open }) => sum + open, 0)
  const waiting = prototypes.filter(({ open }) => open > 0).length
  return html`<p class="lead">${
    total === 0
      ? 'No open comments'
      : `${plural(total, 'open comment')} on ${waiting} of ${prototypes.length}`
  }</p>
<div class="list">${prototypes.map(prototypeRow)}</div>`
}

export function adminBody({
  prototypes,
  origin,
}: {
  prototypes: Prototype[]
  origin: string
}): Html {
  return html`${prototypes.length > 0 ? prototypeList(prototypes) : firstPrototype(origin)}
<p id="status" role="status" class="unseen"></p>`
}
