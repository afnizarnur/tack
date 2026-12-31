import { html } from 'hono/html'
import { hostOf, type LegalContext, legalPage, NO_DETAILS, runBy } from './legal'

export function termsPage(c: LegalContext) {
  const { name, email } = hostOf(c)
  return legalPage(c, {
    path: '/terms',
    title: 'Terms',
    summary: 'The rules for using this Tack, in plain words.',
    updated: '31 December 2026',
    short: [
      'Be kind, and keep review links to the people they are meant for.',
      'What you write stays yours.',
      'Tack comes as it is, without promises.',
    ],
    sections: [
      {
        id: 'who',
        title: 'Who runs this Tack',
        body: html`<p>${runBy(name)} Tack is open-source software that anyone can run, and these terms are only about the Tack at this address. By commenting here, or by using a space on it, you agree to them. If you don't agree, please don't use it.</p>`,
      },
      {
        id: 'use',
        title: 'Using it well',
        body: html`<ul>
<li>Don't post anything illegal, hateful or meant to hurt someone.</li>
<li>Don't post passwords, or private information about other people.</li>
<li>Don't pretend to be someone else.</li>
<li>Don't try to break Tack, get around its limits or read comments that were not shared with you.</li>
</ul>
<p>Anyone with a review link can read the comments on that prototype. Pass it on only if the person who sent it to you is fine with that.</p>`,
      },
      {
        id: 'yours',
        title: 'What you write',
        body: html`<p>Your comments stay yours. You let the person running this Tack store them and show them to everyone with the review link. You also let the owner of the prototype use your feedback in their work, and read it with an AI assistant.</p>
<p>You can delete your own comments. What Tack keeps about you, and how to have it erased, is on the <a href="/privacy">privacy page</a>.</p>`,
      },
      {
        id: 'space',
        title: 'If you have your own space',
        body: html`<p>Your token works like a password, so keep it private. You are responsible for what is done with it, for the prototypes you add and for the people you share review links with.</p>`,
      },
      {
        id: 'end',
        title: 'When access ends',
        body: html`<p>You can stop using Tack at any time. The person running it can delete comments, change review links, pause a space or end a token, for example when someone breaks these rules. They can also stop running it.</p>`,
      },
      {
        id: 'promises',
        title: 'No promises',
        body: html`<p>Tack is offered as it is. It can be offline, change or lose data, so keep your own copy of anything you can't miss. As far as the law allows, the person running this Tack is not responsible for what you lose by using it. Nothing here takes away rights the law gives you.</p>`,
      },
      {
        id: 'changes',
        title: 'Changes and questions',
        body: html`<p>These terms can change. The date below says when they last did. ${
          email
            ? html`Questions? Write to <a href="mailto:${email}">${email}</a>.`
            : html`${NO_DETAILS}, so with questions, ask whoever sent you the review link.`
        }</p>`,
      },
    ],
  })
}
