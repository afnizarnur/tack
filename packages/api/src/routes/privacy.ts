import { pageTags } from '@tack/shared/page-tags'
import type { Context } from 'hono'
import { html, raw } from 'hono/html'
import type { Env } from '../env'
import { reviewerMode } from '../lib/reviewers'

const MISSING = 'The person running this Tack has not added their details yet'

function intro(name: string) {
  return name ? html`Tack is run by ${name}.` : html`${MISSING}.`
}

function erase(email: string, what: string) {
  return email
    ? html`To have ${what} erased, write to
        <a href="mailto:${email}">${email}</a>.`
    : html`${MISSING}, so to have ${what} erased, ask whoever sent you the review link.`
}

type Html = ReturnType<typeof html>
type Words = { who: Html; seen: Html; host: Html; kept: Html; erased: string; after: Html | '' }

const google: Words = {
  who: html`<h2>From your Google account</h2>
      <p>
        When you sign in, Google shares your name, your email address, a link to your profile photo
        and an ID that tells your account apart from others. Tack uses these only to show who wrote
        a comment and to decide who can edit or delete it. Tack never sees your password, and it
        can't open your Gmail, Drive or anything else in your account.
      </p>`,
  seen: html`Anyone with the review link can see the comments, with your name and photo. Only the
        owner of the project can look up your email.`,
  host: html`The person running this Tack can also reach what is stored in its database, and the
        owner of each project can see the emails of the people who sign in or comment on it.`,
  kept: html`Profile photos load straight from Google. Your browser keeps a sign-in key for the
        prototype until you sign out, and the key stops working after 30 days without use.`,
  erased: 'your account and everything linked to it',
  after: html`You can also remove Tack from your
        <a href="https://myaccount.google.com/connections">Google account's connections</a>.`,
}

const guests: Words = {
  who: html`<h2>Your name</h2>
      <p>
        Tack keeps the name you type and shows it next to your comments. It does not ask for your
        email, and it does not check the name.
      </p>`,
  seen: html`Anyone with the review link can see the comments, with the name you typed.`,
  host: html`The person running this Tack can also reach what is stored in its database.`,
  kept: html`Your browser keeps a key for the prototype, so Tack knows which comments are yours.
        The key stops working after a year without use, and nobody can bring it back.`,
  erased: 'your comments and your name',
  after: '',
}

const SUMMARY = 'What Tack keeps when you comment on a prototype, and how to have it deleted.'

export function privacyPage(c: Context<{ Bindings: Env }>) {
  const words = reviewerMode(c.env) === 'guests' ? guests : google
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  )
  c.header('X-Content-Type-Options', 'nosniff')
  return c.html(html`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${raw(pageTags({ title: 'Privacy', summary: SUMMARY, site: new URL(c.req.url).origin, path: '/privacy' }))}
    <link rel="stylesheet" href="/site.css" />
  </head>
  <body>
    <main>
      <span class="pin" aria-hidden="true"></span>
      <h1>Privacy</h1>
      <p>
        ${intro(c.env.HOST_NAME?.trim() ?? '')} This page says what Tack keeps when you comment on a
        prototype, and how to have it deleted. Last updated 25 December 2026.
      </p>

      ${words.who}

      <h2>When you comment</h2>
      <ul>
        <li>What you write, your replies and your reactions.</li>
        <li>The page address and the part of the page you clicked, including its visible text.</li>
        <li>Your window size, your light or dark setting, and your browser type.</li>
      </ul>
      <p>Tack doesn't keep what you type into the prototype's own form fields.</p>

      <h2>Who can see it</h2>
      <p>
        ${words.seen} The owner may use an AI assistant to read the
        comments and reply to them. Your information is never sold or used for ads.
      </p>
      <p>${words.host}</p>

      <h2>Where it is kept</h2>
      <p>
        Everything is stored with Cloudflare, which also handles your IP address to deliver Tack and
        limit abuse. ${words.kept}
      </p>

      <h2>Deleting your information</h2>
      <p>
        You can delete your own comments at any time. They disappear for everyone, but a copy stays
        in the database until you ask for it to be erased. ${erase(c.env.CONTACT_EMAIL?.trim() ?? '', words.erased)}
        ${words.after}
      </p>
      <footer><a href="/">Tack</a></footer>
    </main>
  </body>
</html>`)
}
