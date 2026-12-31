import { pageTags } from '@tack/shared/page-tags'
import type { Context } from 'hono'
import { html, raw } from 'hono/html'
import type { Env } from '../env'

export type LegalContext = Context<{ Bindings: Env }>
export type Html = ReturnType<typeof html>
export type Section = { id: string; title: string; body: Html }

export const NO_DETAILS = 'The person running this Tack has not added their details yet'

/** Who runs this Tack and how to reach them, as they gave it during setup. */
export const hostOf = (c: LegalContext) => ({
  name: c.env.HOST_NAME?.trim() ?? '',
  email: c.env.CONTACT_EMAIL?.trim() ?? '',
})

export const runBy = (name: string) => (name ? html`Tack is run by ${name}.` : html`${NO_DETAILS}.`)

type LegalPage = {
  path: '/privacy' | '/terms'
  title: string
  summary: string
  updated: string
  /** The page in a few lines, for everyone who reads no further. */
  short: string[]
  sections: Section[]
}

const PAGES = [
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
] as const

/** The pages about rules look like the docs, with the same styles. */
export function legalPage(
  c: LegalContext,
  { path, title, summary, updated, short, sections }: LegalPage,
) {
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  )
  c.header('X-Content-Type-Options', 'nosniff')
  const list = html`<ul>${sections.map(({ id, title }) => html`<li><a href="#${id}">${title}</a></li>`)}</ul>`
  return c.html(html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${raw(pageTags({ title, summary, site: new URL(c.req.url).origin, path }))}
<script src="/pin.js"></script>
<link rel="stylesheet" href="/look.css">
<link rel="stylesheet" href="/frame.css">
<link rel="stylesheet" href="/docs.css">
<link rel="stylesheet" href="/texture.css">
<link rel="stylesheet" href="/legal.css">
<link rel="stylesheet" href="/states.css">
<script src="/frame.js" defer></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<div class="field">
<header class="wrap">
<a class="logo" href="/"><span class="logo-mark" aria-hidden="true"></span>Tack</a>
<nav aria-label="Main">${PAGES.map(([to, name]) => html`<a href="${to}"${to === path ? raw(' aria-current="page"') : ''}>${name}</a>`)}</nav>
</header>
<div class="wrap top">
<h1>${title}</h1>
<p class="lede">${summary}</p>
</div>
</div>
<div class="wrap frame legal">
<nav class="side" aria-label="On this page"><p class="group">On this page</p>${list}</nav>
<main id="content" tabindex="-1">
<section class="short" aria-labelledby="in-short"><h2 id="in-short">In short</h2><ul>${short.map((line) => html`<li>${line}</li>`)}</ul></section>
${sections.map(({ id, title, body }) => html`<h2 id="${id}">${title}</h2>\n${body}\n`)}
<p class="updated">Last updated ${updated}.</p>
</main>
</div>
<footer class="field">
<div class="wrap">
<ul class="links">
<li><a href="/docs">Docs</a></li>
<li><a href="/privacy">Privacy</a></li>
<li><a href="/terms">Terms</a></li>
</ul>
</div>
<div class="word" aria-hidden="true">Tack</div>
</footer>
</body>
</html>`)
}
