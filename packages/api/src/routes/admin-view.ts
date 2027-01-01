import { html } from 'hono/html'
import { block, day, type Html } from '../lib/page'
import type { Host } from '../services/host'
import { releasePage } from '../services/new-version'
import type { Person, Prototype, WaitingLink } from '../services/overview'
import { setupPrompt } from './invite'

// Tack's type and colours on a neutral page, so the counts and the main button stand out. The colours
// come from look.css, so they follow the pin.
const STYLE = `:root{--page:light-dark(#f2f2f4,#141416);--hover:color-mix(in srgb,var(--ink) 7%,transparent);--hair:color-mix(in srgb,var(--ink) 13%,transparent)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;background:var(--page)}
body{display:flex;flex-direction:column;min-height:100vh;margin:0;background:var(--page);color:var(--text);font:.875rem/1.5 var(--sans);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
[hidden]{display:none!important}
.unseen{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
h1,h2,h3,p,ul,form{margin:0;padding:0}
ul{list-style:none}
h1,h2,h3{text-wrap:balance;overflow-wrap:anywhere}
h1,h2{font-family:var(--title);font-weight:800;letter-spacing:-.03em;line-height:1.08}
p{text-wrap:pretty;overflow-wrap:anywhere}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.wrap{width:100%;max-width:828px;margin:0 auto;padding-inline:24px}
.bar{display:flex;align-items:center;justify-content:space-between;padding-block:18px}
.logo{display:flex;align-items:center;gap:8px;color:inherit;font:800 1.375rem/1 var(--title);letter-spacing:-.03em;text-decoration:none}
.logo .logo-mark{width:18px;height:23px}
main{flex:1;padding-block:clamp(20px,5vh,52px) 72px}
.hello{display:flex;align-items:flex-end;gap:16px;margin-bottom:44px}
.hello div{flex:1;min-width:0}
h1{font-size:clamp(2.25rem,1.7rem + 2.4vw,3.25rem);line-height:1;letter-spacing:-.04em}
.hello p{margin-top:9px;color:var(--text-2);font-size:1rem}
section+section{margin-top:44px}
section>h2{margin-bottom:14px;font-size:1.375rem}
.sheet{position:relative;border-radius:22px;background:var(--raised);color:var(--text)}
.sub{color:var(--text-2)}
.row{display:flex;align-items:center;gap:15px;min-width:0;padding:16px 20px}
.list>*+*{border-top:1px solid var(--hair)}
.grow{flex:1;min-width:0}
h3{font-size:.9375rem;font-weight:600;line-height:1.45;letter-spacing:-.005em}
.news h2{font:600 .9375rem/1.45 var(--sans);letter-spacing:-.005em}
.acts{display:flex;flex:none;gap:8px}
.btn,button[data-copy]{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 15px;border:0;border-radius:999px;background:var(--hover);color:var(--ink);font:600 .875rem/1 var(--sans);text-decoration:none;white-space:nowrap;transition:background-color .15s,scale .15s}
.btn.main{min-height:42px;padding:0 20px;background:var(--accent);color:var(--accent-text)}
.bar .btn{margin-right:-15px}
.btn.bare{background:none;color:inherit;font-weight:500}
.pin,.face{display:grid;flex:none;place-items:center;min-width:34px;height:34px}
.pin{padding:0 8px;border-radius:99px 99px 99px 6px;background:var(--accent);color:var(--accent-text);font:700 .9375rem/1 var(--sans);font-variant-numeric:tabular-nums}
.pin.none{background:var(--hover);color:var(--text-2)}
.face{border-radius:50%;background:var(--soft);color:var(--ink);font:700 .9375rem/1 var(--title)}
.tag{display:inline-block;margin-left:4px;padding:2px 9px;border-radius:99px;background:var(--soft);color:var(--ink);font-size:.75rem;font-weight:600;line-height:1.4}
.icon{display:block;width:18px;height:18px;background:currentColor;mask:center/contain no-repeat}
.icon.copy{mask-image:url("/icons/copy.svg")}
.icon.tick{mask-image:url("/icons/tick.svg")}
.square{position:relative;display:grid;flex:none;width:36px;padding:0;place-items:center}
.square .icon{grid-area:1/1;transition:opacity .15s,scale .2s cubic-bezier(.3,1.4,.5,1)}
.square:not([data-said="Copied"]) .tick,.square[data-said="Copied"] .copy{opacity:0;scale:.6}
.square::after{content:"Copy link";position:absolute;bottom:calc(100% + 7px);left:50%;translate:-50% 0;padding:6px 9px;border-radius:8px;background:#17181a;color:#fff;font:500 .75rem/1.2 var(--sans);opacity:0;pointer-events:none;transition:opacity .12s}
.square[data-said]::after{content:attr(data-said);opacity:1}
.square:focus-visible::after{opacity:1}
.close{width:36px;padding:0;font-size:1.0625rem}
.close::before,.close::after{content:"";position:absolute;width:14px;height:1.6px;border-radius:2px;background:currentColor;rotate:45deg}
.close::after{rotate:-45deg}
.who{display:flex;align-items:center;gap:13px;margin-bottom:20px}
.who .face{width:44px;height:44px;font-size:1.1875rem}
.who h2{font-size:1.375rem}
.who .close{position:relative;align-self:flex-start}
.mini{display:flex;flex-wrap:wrap;gap:1px 14px;padding:10px 14px}
.mini+.mini{border-top:1px solid var(--hair)}
.mini span{flex:1 1 180px;min-width:0;font-weight:550;overflow-wrap:anywhere}
.mini small{color:var(--text-2);font-size:.8125rem;line-height:1.6}
.minis{margin-bottom:8px;border-radius:14px;background:var(--hover)}
.act{display:flex;align-items:center;gap:20px;padding:15px 0}
.act+.act{border-top:1px solid var(--hair)}
.act:last-child{padding-bottom:0}
.act div{flex:1;min-width:0}
.act p{color:var(--text-2);font-size:.8125rem;line-height:1.45}
.toast{position:fixed;z-index:9;bottom:24px;left:50%;width:max-content;max-width:calc(100vw - 32px);padding:13px 20px;border-radius:16px;background:#17181a;box-shadow:0 0 0 1px rgb(255 255 255/.12),0 16px 40px -12px rgb(0 0 0/.5);color:#fff;font-weight:500;translate:-50% 0;animation:away .2s 6s forwards}
@keyframes away{to{opacity:0;visibility:hidden}}
.notice{margin-bottom:26px;padding:13px 20px;border-radius:16px;background:var(--deep);color:var(--on-deep);font-weight:500}
.dialog{width:min(420px,calc(100vw - 32px));margin:auto;padding:24px;border:0;border-radius:22px;background:var(--raised);color:var(--text);box-shadow:0 30px 70px -20px rgb(0 0 0/.45)}
.dialog::backdrop{background:rgb(12 12 14/.42)}
.dialog h2{font-size:1.5rem}
.dialog.person{width:min(500px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow-y:auto;overscroll-behavior:contain}
.dialog>p{margin-top:6px}
.dialog .new{display:grid;gap:15px;margin-top:20px}
label{color:var(--ink);font-weight:600}
input{display:block;width:100%;height:44px;margin-top:6px;padding:0 14px;border:1.5px solid var(--edge);border-radius:13px;background:var(--raised);color:var(--text);font-size:1rem;font-weight:400}
input:focus-visible{border-color:var(--ink);outline:3px solid var(--hover);outline-offset:0}
.pair{display:flex;gap:8px;justify-content:flex-end;margin-top:5px}
.pair .btn{min-height:42px}
.box{max-width:560px;margin:0 auto;padding:clamp(22px,4vw,34px);font-size:1rem}
.box h1,.box h2{font-size:1.875rem;line-height:1.08}
.box>*+*{margin-top:15px}
.box p{color:var(--text-2)}
.box strong{color:var(--text);font-weight:600}
.box .small{font-size:.875rem}
.box a:not(.btn){color:var(--ink);font-weight:600;text-decoration-thickness:1.5px;text-underline-offset:.26em}
.box .notice{margin-bottom:0;color:var(--on-deep)}
code{padding:1px 6px;border-radius:6px;background:var(--soft);color:var(--ink);font:.875em/1.5 var(--mono);overflow-wrap:anywhere}
pre{margin:0;padding:16px 18px;border-radius:16px;background:var(--deep);color:var(--on-deep);font:.8125rem/1.7 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere}
.give{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 18px;border-radius:999px;background:var(--hover)}
.give pre{flex:1;min-width:0;padding:0;overflow:hidden;border-radius:4px;background:none;color:var(--text);font:500 .9375rem/1.5 var(--sans);text-overflow:ellipsis;white-space:nowrap;user-select:all}
.give .btn{flex:none;min-width:112px}
.box .once{font-size:.875rem}
.box>.btn{margin-top:22px}
footer{padding-bottom:26px}
.links{display:flex;gap:20px;justify-content:center}
.links a{color:var(--text-2);text-decoration:none}
@media (hover:hover){
.square:hover::after{opacity:1}
.btn:hover,button[data-copy]:hover{background:color-mix(in srgb,var(--ink) 13%,transparent)}
.btn.main:hover{background:color-mix(in srgb,var(--accent) 88%,var(--ink))}
.btn.bare:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
.links a:hover{color:var(--text)}
}
@media (pointer:coarse){.btn,button[data-copy]{min-height:44px}.square,.close{width:44px}}
@media (prefers-reduced-motion:no-preference){
.btn:active,button[data-copy]:active{scale:.97}
.dialog{opacity:0;translate:0 8px;transition:opacity .16s,translate .2s cubic-bezier(.19,1,.22,1),overlay .16s allow-discrete,display .16s allow-discrete}
.dialog:popover-open{opacity:1;translate:none}
@starting-style{.dialog:popover-open{opacity:0;translate:0 8px}}
.toast{animation:up .28s cubic-bezier(.19,1,.22,1),away .2s 6s forwards}
@keyframes up{from{opacity:0;translate:-50% 14px}}
}
@media (max-width:640px){
.wrap{padding-inline:16px}
.hello{display:grid;justify-items:start;gap:20px}
.row{gap:12px;padding:14px 16px}
.act{flex-wrap:wrap;gap:10px}
.act div{flex-basis:100%}
}`

/** The frame of every page here. Someone who is not signed in only sees the logo. */
export const app = (host?: Host) => ({
  style: STYLE,
  top: html`<header class="wrap bar">${
    host
      ? html`<a class="logo" href="/"><span class="logo-mark" aria-hidden="true"></span>Tack</a><form method="post" action="/admin/sign-out"><button class="btn bare" title="Signed in as ${host.name}">Sign out</button></form>`
      : html`<span class="logo"><span class="logo-mark" aria-hidden="true"></span>Tack</span>`
  }</header>`,
})

export const smallBody = (title: string, body: Html) =>
  html`<div class="sheet box"><h1>${title}</h1>${body}</div>`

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

/** What waits, over all prototypes. */
function headline(prototypes: Prototype[]) {
  const total = prototypes.reduce((sum, { open }) => sum + open, 0)
  const waiting = prototypes.filter(({ open }) => open > 0).length
  if (total === 0) return html`<h1>No open comments</h1>`
  return html`<h1>${plural(total, 'open comment')}</h1><p>On ${waiting} of ${plural(prototypes.length, 'prototype')}</p>`
}

const pin = (open: number) =>
  html`<span class="pin${open ? '' : ' none'}"><span aria-hidden="true">${open}</span><span class="unseen">${plural(open, 'open comment')}</span></span>`

function prototypeRow({ name, allowedOrigins, open, lastCommentAt, link }: Prototype) {
  const last = lastComment(lastCommentAt)
  if (!link) {
    const origins =
      allowedOrigins.map((origin) => origin.replace(/^https?:\/\//, '')).join(', ') ||
      'No address yet'
    return html`<li class="row">${pin(open)}<div class="grow"><h3>${name}</h3><p class="sub">${origins}. ${last}. Ask your assistant to save its address.</p></div></li>`
  }
  return html`<li class="row">${pin(open)}<div class="grow"><h3>${name}</h3><p class="sub">${last}</p></div>
<div class="acts"><button type="button" class="btn square" data-copy-text="${link}" aria-label="Copy link to ${name}" hidden><span class="icon copy" aria-hidden="true"></span><span class="icon tick" aria-hidden="true"></span></button><a class="btn" href="${link}" target="_blank" rel="noopener noreferrer" aria-label="Open ${name}">Open</a></div></li>`
}

const prototypeList = (prototypes: Prototype[]) =>
  html`<section><h2>Your prototypes</h2><div class="sheet"><ul class="list">${prototypes.map(prototypeRow)}</ul></div></section>`

const firstPrototype = (origin: string) =>
  html`<section class="sheet box"><h2>Add your first prototype</h2>
<p>Open your coding assistant in the prototype's folder and paste this message.</p>
${block('prompt', 'message', setupPrompt(origin))}</section>`

const face = (name: string) =>
  html`<span class="face" aria-hidden="true">${[...name.trim()][0]?.toUpperCase() ?? ''}</span>`

const press = (path: string, label: string, whose: string) =>
  html`<form method="post" action="/admin/invites/${path}"><button class="btn" aria-label="${label} ${whose}">${label}</button></form>`

const action = (title: string, text: string, path: string, label: string, whose: string) =>
  html`<div class="act"><div><h3>${title}</h3><p>${text}</p></div>${press(path, label, whose)}</div>`

const closer = (id: string) =>
  html`<button type="button" class="btn close" popovertarget="${id}" popovertargetaction="hide" aria-label="Close"></button>`

const statusOf = ({ paused, hasToken }: Person) =>
  paused ? 'Paused' : hasToken ? '' : 'No active token'

const tagged = (tag: string) => (tag ? html` <span class="tag">${tag}</span>` : '')

function personRow(person: Person) {
  const { inviteId, name, projects } = person
  const open = projects.reduce((sum, project) => sum + project.open, 0)
  return html`<div class="row">${face(name)}<div class="grow"><h3>${name}${tagged(statusOf(person))}</h3><p class="sub">${plural(projects.length, 'prototype')}, ${open} open</p></div><button type="button" class="btn" popovertarget="person-${inviteId}" aria-label="Manage ${name}">Manage</button></div>`
}

function personDialog(person: Person) {
  const { inviteId, name, email, paused, hasToken, projects } = person
  const id = `person-${inviteId}`
  return html`<div popover id="${id}" class="dialog person" role="dialog" aria-labelledby="${id}-name">
<div class="who">${face(name)}<div class="grow"><h2 id="${id}-name">${name}</h2><p class="sub">${email}${tagged(statusOf(person))}</p></div>${closer(id)}</div>
${
  projects.length > 0
    ? html`<div class="minis">${projects.map(
        (project) =>
          html`<div class="mini"><span>${project.name}</span><small>${project.open} open</small><small>${lastComment(project.lastCommentAt)}</small></div>`,
      )}</div>`
    : ''
}
${action('New token', 'Makes a link that gives them a new token. Their old one stops working when they use the link.', `${inviteId}/token-link`, 'New token link', `for ${name}`)}
${
  paused
    ? action(
        'Resume',
        'Brings their comments, posting and token back, with the same review links.',
        `${inviteId}/resume`,
        'Resume space',
        `of ${name}`,
      )
    : action(
        'Pause',
        'Hides comments on their prototypes, and stops posting and their token. Nothing is deleted.',
        `${inviteId}/pause`,
        'Pause space',
        `of ${name}`,
      )
}
${
  hasToken
    ? action(
        'End token',
        'Cuts off their assistant at once. People can still comment. A new token link lets them back in.',
        `${inviteId}/end-token`,
        'End token',
        `of ${name}`,
      )
    : ''
}</div>`
}

const waitingRow = ({ id, name, email, tokenLink, expiresAt }: WaitingLink) =>
  html`<div class="row">${face(name)}<div class="grow"><h3>${name} <span class="tag">${tokenLink ? 'New token link' : 'Invited'}</span></h3><p class="sub">${email}. Link works until ${day(expiresAt)}</p></div>${press(`${id}/cancel`, 'Cancel link', `for ${name}`)}</div>`

const inviteForm = (forGuests: boolean) =>
  html`<div popover id="invite" class="dialog" role="dialog" aria-labelledby="invite-title"><h2 id="invite-title">Invite someone</h2>
<p class="sub">They get their own space for prototypes. You send them the link.</p>
<form method="post" action="/admin/invites" class="new">
<label>Name<input name="name" required maxlength="60" autocomplete="off" autofocus></label>
<label>${forGuests ? 'Email' : 'Google email'}<input name="email" type="email" required maxlength="254" autocomplete="off"></label>
<div class="pair"><button type="button" class="btn" popovertarget="invite" popovertargetaction="hide">Cancel</button><button class="btn main">Make invite link</button></div>
</form></div>`

const peopleList = (people: Person[], waiting: WaitingLink[]) =>
  html`<section><h2>People</h2>${
    people.length + waiting.length === 0
      ? html`<div class="sheet row"><p class="sub">Nobody else is on your Tack.</p></div>`
      : html`<div class="sheet list">${people.map(personRow)}${waiting.map(waitingRow)}</div>`
  }</section>`

const newVersionRow = (version: string) =>
  html`<section class="sheet row news"><div class="grow"><h2>Tack ${version.slice(1)} is ready</h2><p class="sub">Run <code>bun run update</code> in your Tack folder.</p></div><a class="btn" href="${releasePage(version)}" target="_blank" rel="noopener noreferrer">What is new</a></section>`

export function adminBody({
  prototypes,
  people,
  waiting,
  newVersion,
  origin,
  forGuests,
}: {
  prototypes: Prototype[]
  people: Person[]
  waiting: WaitingLink[]
  newVersion: string | null
  origin: string
  forGuests: boolean
}): Html {
  return html`<div class="hello"><div>${prototypes.length > 0 ? headline(prototypes) : html`<h1>Your prototypes</h1>`}</div><button type="button" class="btn main" popovertarget="invite">Invite someone</button></div>
${newVersion ? newVersionRow(newVersion) : ''}
${prototypes.length > 0 ? prototypeList(prototypes) : firstPrototype(origin)}
${peopleList(people, waiting)}${people.map(personDialog)}${inviteForm(forGuests)}
<p id="status" role="status" class="unseen"></p>`
}
