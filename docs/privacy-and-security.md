# Privacy and security

Every Tack has a short privacy page for reviewers at `/privacy`, with the host's name and contact email. This page has the details, for the people who add Tack to a prototype or run one.

## What a comment stores

- The page address with its query string. The review code is taken out first. A hash is kept only when it is used for routing, such as `#/settings`.
- The window size, light or dark, and the browser's user agent.
- Who wrote it, the element's visible text (up to 500 characters) and a trimmed copy of its markup.

Typed field values and password fields are never stored.

The markup keeps these attributes: `id`, `class`, `role`, `type`, `name`, `for`, `placeholder`, `alt`, `title`, `aria-label`, `href` and `src` (address and path only), `disabled`, `open`, `lang`, `dir`, and the test and id data attributes (`data-testid`, `data-test`, `data-cy`, `data-qa`, `data-id`, `data-tack-id`).

A deleted comment disappears for everyone, but stays in the database until the host removes it there.

## What a project stores

- Its name, its list of allowed addresses, its key and its review code.
- The full address reviewers start on, if you or your assistant saved one. It keeps its path and query string. A review code or comment id is taken out first, and a hash is kept only when it is used for routing. Do not save an address that carries a token.
- The address of a Slack channel, if you connected one. It is stored as it is, because Tack needs it to send, and it is never shown again. The host can read it in the database.

## Keep real data out

- Put `data-tack-ignore` on any part that shows real data, including text your app renders from what someone typed. Tack then stores no text, markup or ids from it, only its position in the page.
- Do not open a review link on a URL that carries a token in its query string.

## What Tack keeps about people

- For each person who signs in: their Google name, email, the link to their photo and Google's id for them. Google's access keys are not kept.
- For each guest, on a Tack where people type a name: that name, and no email. Nobody checks the name.
- For each invite: the name and email it was made for, and when it was made, accepted or revoked.
- If a project is connected to Slack, its new comments go to that channel with the writer's name. Deleting a comment in Tack does not delete it in Slack.
- Tokens, invite links, admin links and sign-ins are stored only as hashes, so nobody can read them back from the database.
- Photos of people who signed in with Google load from Google's servers in each reviewer's browser.

## Who can see what

| Who | What they can reach |
| --- | --- |
| Anyone with the review link | Every comment in that project, with names and photos |
| The owner of a space | The same, and they can delete any comment and look up the email of a person who signs in or comments in their projects |
| Someone with a token | Every project in that token's space: read, reply, resolve, delete, and change its key, review code and addresses |
| The host | Everything in the database, for every space on their Tack |

- A Tack is divided into spaces. The host has one, and each accepted invite makes another. A token or an owner of one space cannot reach a project in another, and a project outside the space looks the same as one that does not exist.
- That separation keeps invited people apart from each other and from the host's assistant. It does not keep anything from the host, who runs the database. If that matters to you, [run your own](self-hosting.md).

## The admin page

The host has a page at `/admin` on their Tack. Only the owner of the host's space, or someone who used an admin link, can open it. This is checked on every request.

- For the host's own prototypes it shows the name, address, open comments, last activity and review link.
- For each invited person it shows their name, email, whether their space is paused or has no active token, and each project's name, open comments and last activity.
- For each link that is still waiting it shows the name, email and end date.
- It does not show comment text, or the addresses and review links of invited people's projects. The host can still read those in the database.
- An admin link opens the page for anyone who has it. It works once, for 15 minutes. Looking at the link does not use it up, pressing the button does.
- Your assistant can make admin links, and so can anyone with a token of your own space. Revoking a token does not end a sign-in that was started from its link. That ends on "Sign out", or after 7 days.
- The sign-in lasts 7 days, in a cookie that scripts cannot read and that only works on the Tack's own address. "Sign out" ends it on the server.
- When you open it, your Tack asks GitHub for the newest release, to tell you when there is a new version. It sends nothing about you, your Tack or its comments, and it does not ask at any other time.
- It is separate from sign-ins on prototypes. Neither works in place of the other.
- If someone else signs in there, they are sent back and nothing about them is saved.

## The site

- The landing page and the docs show how many stars Tack has on GitHub. Your Tack asks GitHub for that number, about once an hour while people visit and when you deploy, and sends nothing about them. Their browsers do not contact GitHub.

## Review links

- The project key is public. The review code is a shared password with low secrecy.
- If a link leaks, make a new code with `update_project`. Everyone's widget then disappears on its next sync, losing any unsent text, until they get the new link.
- Analytics that record the first page URL may record the code.

## Sign-ins

- The code and your sign-in are kept in the prototype's own `localStorage`, so any script on the prototype can read them. With them, that script can read every comment in the project and act as you, in that project. It cannot reach your Google account.
- Prototypes under one address, such as `example.com/a/` and `example.com/b/`, share this storage. A script on one can use the sign-ins of the others, and an owner's sign-in can also delete comments and look up emails. Only put prototypes you trust on a shared address, and give others their own subdomain.
- A wildcard address such as `https://myproto-*.vercel.app` also matches names strangers can register. Use exact addresses where you can.
- The last name a guest typed is kept there too, to fill it in on other prototypes at that address.
- A guest has the same kind of key, for that project and address only. It ends after a year without use.
- Signing out, or 30 days without use, ends a sign-in on a prototype on the server too. If you sign out while offline, it only ends in that browser until the 30 days pass.

## Tokens and invites

- A token has no end date. It works until the host revokes it.
- Anyone who has an invite link can accept it, not only the person it was made for. They would get the new space and its token. Send it privately, and use `revoke_invite` if it went to the wrong person.
- The same goes for a token link, which gives a new token for a space that already has projects in it.
- Becoming the owner takes more than the link: the person has to sign in with the invited Google email. On a Tack where people type a name, nobody becomes the owner.
- `revoke_invite` on an accepted invite ends the tokens of that space. Its prototypes keep showing comments, people can still post, and its owner keeps their rights. To stop those too, the host can use `pause_space`. See [Invite people](look-after.md#invite-people).

## Unwanted comments

- A Google account stops simple bots. A real person can still post spam.
- With just a name there is no such check. Share the review link only with people you trust, or use Google sign-in.
- The API can block a person from every project in a space (`/v1/blocks`, owners only), but the widget has no buttons for it yet.
- A new review code shuts out everyone who does not get the new link.
- A comment can ask your assistant for an invite or an admin link. The assistant is told not to give it, and Tack refuses replies, resolve notes and project names that contain one as it is. That is a safety net, not a guarantee.
- Comments are written by other people, and your assistant reads them. Check what it plans to do before it changes code because of a comment.

## Report a problem

To report a security problem in Tack itself, see [SECURITY.md](../SECURITY.md).
