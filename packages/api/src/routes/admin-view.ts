import { html } from 'hono/html'
import { block, day, type Html } from '../lib/page'
import type { Host } from '../services/host'
import type { Person, Prototype, WaitingLink } from '../services/overview'
import { setupPrompt } from './invite'

// Goes after the shared style of the private pages, and takes the colours of the landing page.
export const ADMIN_STYLE = `
:root{--bg:light-dark(#fff,#131315);--text-2:light-dark(#505158,#b0b1b8);--rule:light-dark(#e2e2e5,#303136);--line:light-dark(#8a8b92,#80818a);--block:light-dark(#f4f4f5,#1f1f22)}
body{line-height:1.5;-webkit-font-smoothing:antialiased}
main{max-width:800px;padding-block:20px 64px}
[hidden]{display:none!important}
h1{margin:0;overflow-wrap:anywhere;font-size:32px;font-weight:600;line-height:1.2;letter-spacing:-.02em}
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
.people{position:relative;margin-top:64px}
.title{margin:0;font-size:20px;font-weight:600;line-height:1.3}
.tag{display:inline-block;margin-left:4px;padding:0 8px;border:1px solid var(--rule);border-radius:999px;color:var(--text-2);font-size:13px;font-weight:400}
summary{cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
.count{flex:none}
.chev{flex:none;width:9px;height:9px;margin-right:6px;border:solid var(--line);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
[open]>summary .chev{transform:rotate(225deg)}
.inside{padding-bottom:20px}
.mini{display:flex;gap:16px;padding:6px 0;color:var(--text);font-size:15px}
.mini span{flex:1;min-width:0;overflow-wrap:anywhere}
.mini small{color:var(--text-2);font-size:14px}
.act{display:flex;align-items:center;gap:8px 24px;margin-top:12px;font-size:14px}
.act p{flex:1}
.invite>summary{position:absolute;top:0;right:0}
.title{padding-right:160px}
.people>.list{margin-top:24px}
.fields{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin-top:28px;padding:16px;border-radius:10px;background:var(--block)}
label{flex:1 1 200px;color:var(--text);font-size:14px;font-weight:500}
input{display:block;width:100%;min-height:44px;margin-top:4px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text);font:inherit;font-size:16px;font-weight:400}
.fields .btn.main{margin:0;font-size:14px}
.first{margin-top:24px;padding:24px;border-radius:10px;background:var(--block)}
.first pre{margin:12px 0;background:var(--bg)}
.first button{border-color:var(--text);background:var(--text);color:var(--bg);font-size:14px}
h1+p{margin-top:4px}
.once{display:grid;gap:12px;justify-items:start;margin-top:12px}
.once pre{margin:0}
.unseen{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (max-width:640px){
h1{font-size:28px}
.bar{margin-bottom:32px}
.btn{min-height:44px}
.proto{flex-wrap:wrap}
.proto .acts{flex-basis:100%;padding-left:48px}
.act,.mini{flex-wrap:wrap}
.mini{gap:0 16px}
.mini span{flex-basis:100%}
.act p{flex-basis:100%}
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

function prototypeRow({ name, allowedOrigins, open, lastCommentAt, link }: Prototype) {
  const last = lastComment(lastCommentAt)
  if (!link) {
    const origins =
      allowedOrigins.map((origin) => origin.replace(/^https?:\/\//, '')).join(', ') ||
      'No address yet'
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

const press = (path: string, label: string, whose: string) =>
  html`<form method="post" action="/admin/invites/${path}"><button class="btn" aria-label="${label} ${whose}">${label}</button></form>`

const action = (text: string, path: string, label: string, whose: string) =>
  html`<div class="act"><p>${text}</p>${press(path, label, whose)}</div>`

function personRow({ inviteId, name, email, paused, hasToken, projects }: Person) {
  const open = projects.reduce((sum, project) => sum + project.open, 0)
  const tag = paused ? 'Paused' : hasToken ? '' : 'No active token'
  return html`<details><summary class="row"><div class="grow"><h3>${name}${tag && html` <span class="tag">${tag}</span>`}</h3><p class="small">${email}</p></div><span class="small count">${plural(projects.length, 'prototype')}, ${open} open</span><span class="chev" aria-hidden="true"></span></summary>
<div class="inside">${projects.map(
    (project) =>
      html`<div class="mini"><span>${project.name}</span><small>${project.open} open</small><small>${lastComment(project.lastCommentAt)}</small></div>`,
  )}
${action('Makes a link that gives them a new token. Their old one stops working when they use the link.', `${inviteId}/token-link`, 'New token link', `for ${name}`)}
${
  paused
    ? action(
        'Brings their comments, posting and token back, with the same review links.',
        `${inviteId}/resume`,
        'Resume space',
        `of ${name}`,
      )
    : action(
        'Hides comments on their prototypes, and stops posting and their token. Nothing is deleted.',
        `${inviteId}/pause`,
        'Pause space',
        `of ${name}`,
      )
}
${
  hasToken
    ? action(
        'Cuts off their assistant at once. People can still comment. A new token link lets them back in.',
        `${inviteId}/end-token`,
        'End token',
        `of ${name}`,
      )
    : ''
}</div></details>`
}

const waitingRow = ({ id, name, email, tokenLink, expiresAt }: WaitingLink) =>
  html`<div class="row"><div class="grow"><h3>${name} <span class="tag">${tokenLink ? 'New token link' : 'Invited'}</span></h3><p class="small">${email}, link works until ${day(expiresAt)}</p></div>${press(`${id}/cancel`, 'Cancel link', `for ${name}`)}</div>`

const inviteForm = (
  forGuests: boolean,
) => html`<details class="invite"><summary class="btn">Invite someone</summary>
<form method="post" action="/admin/invites" class="fields">
<label>Name<input name="name" required maxlength="60" autocomplete="off"></label>
<label>${forGuests ? 'Email' : 'Google email'}<input name="email" type="email" required maxlength="254" autocomplete="off"></label>
<button class="btn main">Make invite link</button>
</form></details>`

function peopleSection(people: Person[], waiting: WaitingLink[], forGuests: boolean) {
  const nobody = people.length + waiting.length === 0
  return html`<section class="people"><h2 class="title">People</h2>
${nobody ? html`<p class="small">Nobody else is on your Tack.</p>` : ''}
${inviteForm(forGuests)}
${nobody ? '' : html`<div class="list">${people.map(personRow)}${waiting.map(waitingRow)}</div>`}</section>`
}

export function adminBody({
  prototypes,
  people,
  waiting,
  origin,
  forGuests,
}: {
  prototypes: Prototype[]
  people: Person[]
  waiting: WaitingLink[]
  origin: string
  forGuests: boolean
}): Html {
  return html`${prototypes.length > 0 ? prototypeList(prototypes) : firstPrototype(origin)}
${peopleSection(people, waiting, forGuests)}
<p id="status" role="status" class="unseen"></p>`
}
