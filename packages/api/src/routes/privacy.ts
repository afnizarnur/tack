import { html } from 'hono/html'
import { reviewerMode } from '../lib/reviewers'
import {
  type Html,
  hostOf,
  type LegalContext,
  legalPage,
  NO_DETAILS,
  runBy,
  type Section,
} from './legal'

function erase(email: string, what: string) {
  return email
    ? html`To have ${what} erased, write to
        <a href="mailto:${email}">${email}</a>.`
    : html`${NO_DETAILS}, so to have ${what} erased, ask whoever sent you the review link.`
}

type Words = {
  short: string
  who: Section
  seen: Html
  host: Html
  kept: Html
  erased: string
  after: Html | ''
}

const google: Words = {
  short: 'Anyone with the review link can see your comments, with your name and photo.',
  who: {
    id: 'who',
    title: 'From your Google account',
    body: html`<p>
        When you sign in, Google shares your name, your email address, a link to your profile photo
        and an ID that tells your account apart from others. Tack uses these only to show who wrote
        a comment and to decide who can edit or delete it. Tack never sees your password, and it
        can't open your Gmail, Drive or anything else in your account.
      </p>`,
  },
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
  short: 'Anyone with the review link can see your comments, with the name you typed.',
  who: {
    id: 'who',
    title: 'Your name',
    body: html`<p>
        Tack keeps the name you type and shows it next to your comments. It does not ask for your
        email, and it does not check the name.
      </p>`,
  },
  seen: html`Anyone with the review link can see the comments, with the name you typed.`,
  host: html`The person running this Tack can also reach what is stored in its database.`,
  kept: html`Your browser keeps a key for the prototype, so Tack knows which comments are yours.
        The key stops working after a year without use, and nobody can bring it back.`,
  erased: 'your comments and your name',
  after: '',
}

const SUMMARY = 'What Tack keeps when you comment on a prototype, and how to have it deleted.'

export function privacyPage(c: LegalContext) {
  const words = reviewerMode(c.env) === 'guests' ? guests : google
  const { name, email } = hostOf(c)
  return legalPage(c, {
    path: '/privacy',
    title: 'Privacy',
    summary: SUMMARY,
    updated: '31 December 2026',
    short: [
      words.short,
      'Your information is never sold or used for ads.',
      'You can delete your comments, and ask to have everything erased.',
    ],
    sections: [
      words.who,
      {
        id: 'comment',
        title: 'When you comment',
        body: html`<p>Tack keeps:</p>
<ul>
<li>What you write, your replies and your reactions.</li>
<li>The page address and the part of the page you clicked, including its visible text.</li>
<li>Your window size, your light or dark setting, and your browser type.</li>
</ul>
<p>Tack doesn't keep what you type into the prototype's own form fields.</p>`,
      },
      {
        id: 'see',
        title: 'Who can see it',
        body: html`<p>${runBy(name)} ${words.host}</p>
<p>${words.seen} The owner may use an AI assistant to read the comments and reply to them, and may have new comments sent to a Slack channel, with the name of whoever wrote them. Your information is never sold or used for ads.</p>`,
      },
      {
        id: 'kept',
        title: 'Where it is kept',
        body: html`<p>Everything is stored with Cloudflare, which also handles your IP address to deliver Tack and limit abuse. ${words.kept}</p>`,
      },
      {
        id: 'delete',
        title: 'Deleting your information',
        body: html`<p>You can delete your own comments at any time. They disappear for everyone, but a copy stays in the database until you ask for it to be erased. ${erase(email, words.erased)} ${words.after}</p>`,
      },
    ],
  })
}
