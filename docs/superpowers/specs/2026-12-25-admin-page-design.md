# Tack: an admin page for whoever runs a Tack

Status: direction and layout picked by Afnizar on 2026-12-25. This written design waits for Afnizar's approval.

## Why

Afnizar lost track of the prototypes that use Tack. Today the only way to see them is to ask an assistant, one project at a time, and nothing shows what invited people made.

It has worked if someone who runs a Tack can open one address, see which of their prototypes has open comments, and be on that prototype in one click.

## What Afnizar decided

- The page comes with every deployed Tack. The main focus is people who deploy their own.
- Only whoever runs that Tack can open it. Invited people get no list.
- It shows the host's own prototypes and a People section. Afnizar kept People after hearing that invited people's comments sit in the host's database.
- The layout is A, the list. Mockup: `docs/design/admin-mockup/index.html`, layout A. Its three samples (with people, just you, first day) are the reference for look and order.

- Tack saves each prototype's full address, so its link works before the first comment. This needs a small database update.

Everything else here is a proposal or a builder's call.

## Goals

- The host finds a prototype, sees if comments are waiting, opens it, or copies its review link.
- The host invites someone, replaces a lost token, pauses a space and ends a token without an assistant.
- Someone who already runs a Tack gets the page with a normal update (`bun run setup`, which also updates the database) and no new Google setting.

## Not in this round

- Deleting projects or spaces, or renaming anything. Editing a prototype's address on the page: the assistant does that.
- Reading or answering comments on the page.
- A list for invited people, more than one admin, or a sign-in other than Google.
- Sending invite emails.
- Making the repo public. Until then only Afnizar can use the page. That is a separate decision.

It has failed if anyone but the host can see or change anything, if an invited person's comment text or review link appears, or if token routes and prototypes behave differently from today.

## Approaches

For how to deliver it:

1. **Only the assistant.** `list_projects` returns counts and links. Smallest, but text only, and it needs a connected session.
2. **A page of the host's prototypes.** Does the main job. Needs Google sign-in.
3. **A page with prototypes and people (picked).** Everything in one place, for more to build. Afnizar asked for both parts.

A switcher inside the widget was ruled out: any script on a prototype could use the sign-in there to get the review links of every other project.

For the layout: A, a list (picked). B, a table with people on the right, was the busiest and stacks badly on a phone. C, latest comments first, gets long and hides quiet prototypes.

## Address and sign-in

- The page is `/admin`, served by the Worker the way invite pages are. The existing token routes under `/admin/` keep working exactly as they do.
- Signed out, it shows one line about what it is and a "Sign in with Google" button.
- It uses the redirect address every Tack already has, `/auth/google/callback`.
- The host is the owner of the `default` space. The existing rule stays: the first person to sign in with `OWNER_EMAIL` becomes the owner, and after that the Google account counts, not the email.
- Anyone else is sent back with "That Google account does not run this Tack. Sign in with the owner email you gave during setup." Nothing about them is saved.
- Without Google settings, the page says sign-in is not set up and points to `bun run setup` and the self-hosting guide.
- The sign-in lasts 7 days, in a cookie that scripts cannot read and that is tied to this address. Ownership is checked on every request. "Sign out" ends it on the server.
- It is separate from sign-ins on prototypes. Neither works in place of the other.
- Every change is a POST that must come from the page itself. Other subdomains of the same domain are refused, because prototypes often live there.
- Pages are `no-store`, cannot be framed, are rate limited by IP and escape every value.

## Your prototypes

One row for each project in the `default` space, latest comment activity first, then the newest projects.

- **Open comments**, as a number in a Tack pin: filled when there are some, outlined at zero. It counts open threads that are not deleted.
- **Name**, then the address and "Last comment 2 hours ago", or "No comments yet". Older than 30 days shows a date.
- **Open** goes to the prototype with its review link, in a new tab. **Copy link** copies the same link.
- Above the list: "8 open comments on 3 of 5".

**Where the link goes.** The first of these that exists:

1. The project's saved address (see below).
2. The page of its newest thread that is not deleted, not on localhost, and on an allowed address without `*`. Strangers can register names that match a wildcard, and would get the review code (added after the security review). Keep the path and query, and a hash only if it starts with `#/`.
3. Nothing. The row shows the allowed addresses and "Ask your assistant to save its address", with no buttons. A bare domain is often the wrong page, because several prototypes can share one.

The review code is only ever added to an address the project allows right now, for 1 and 2 alike. A thread's page comes from the reviewer's browser, and the allowed addresses can change later.

**First day.** With no projects, the list is replaced by "Add your first prototype" and the setup message to paste into an assistant, with a copy button. It is the same message the invite page gives.

## The saved address

- `projects` gets one new column for the address, empty for existing projects. Nothing else in the database changes, so the old Worker still runs on the new database.
- `create_project` and `update_project` take an optional full address, including the path, of the page reviewers should start on. `update_project` can also clear it. The `/admin/projects` token route takes it too.
- It must be `http` or `https`, not localhost, at most 2,000 characters, and on an address the project allows. A review code or comment id in it is taken out before saving.
- When it is known, these tools also return the complete review link, so the assistant gives a link that works.
- The tool descriptions and the setup guide tell the assistant to send it. Allowed addresses stay as they are, without paths.
- Existing projects use rule 2 until someone asks their assistant to save an address.

## People

Below the prototypes. If there is nobody and no waiting link: "Nobody else is on your Tack." and the "Invite someone" button.

- **Invite someone** opens a small form for a name and a Google email. The next page shows the link once, with a copy button and a note to send it privately.
- **Each person** is a row with name, email, number of prototypes and open comments. Tags: "Paused", and "No active token" when their assistant cannot connect. Opening the row shows each project's name, open comments and last activity. No comment text, no addresses and no review links.
- **Actions**, inside the opened row, each with one line saying what it does, in place of a second confirmation. All of them can be undone:

| Button | What the line says |
| --- | --- |
| New token link | Makes a link that gives them a new token. Their old one stops working when they use the link |
| Pause space, or Resume space | Hides comments on their prototypes, and stops posting and their token. Nothing is deleted |
| End token | Cuts off their assistant at once. People can still comment. A new token link lets them back in |

- **Waiting links** are rows with the name, email and end date, and "Cancel link". New invites and new token links both show here. Expired, cancelled and replaced links do not.
- The actions do what `create_invite`, `create_token_link`, `pause_space` and `revoke_invite` do today. If someone accepted a link just before it was cancelled, the page says their token was ended.
- After an action the host is back on the page with one line saying what happened.

## Look

- Tack's own black and white from the landing page, light and dark by the system setting, system font.
- One column of up to 760 px. On a phone the buttons go under the name.
- It works without scripts, except the copy buttons, which then stay hidden.

## Setup and docs

- `bun run setup` ends by printing the `/admin` address, and says it needs Google sign-in if that was skipped.
- Docs to update: setup (the full address), self-hosting (the page and how to open it), assistant (inviting works on the page too), privacy and security (what the host sees and the 7-day sign-in), known limits ("There is no page for it" is no longer true).

## Left to the builder

- File layout, sharing the invite page's shell, the name of the new column, and how the page reads its data.
- Exact wording of messages, in the tone of the invite pages.
- The uncommitted draft on the branch `admin-page` was written before this design. Parts that match may be kept if they pass the checks below. It has no prototype links, no pins and a different order.

## Checks

- Sign-in: the owner gets in. A stranger, the owner of an invited space, and someone with the owner email after another person became owner do not, and a stranger leaves nothing in the database.
- The two kinds of sign-in do not work in each other's place, and token routes answer as before.
- Actions from another site, a sister subdomain or a signed-out browser change nothing.
- The link rules above, including a saved address and a thread on an address that is no longer allowed.
- Saving an address: with a path, on another domain, on localhost, with a review code in it, and clearing it. An existing project without one works as before.
- No comment text or review link of an invited person in the page, and names are escaped.
- Each action, and cancelling a link that was just accepted.
- A browser test of signing in, opening a prototype and copying its link, plus screenshots in light, dark and phone size for Afnizar.
- A separate security review, and the full suite once at the end.

## Needs Afnizar's OK

Approving this design, merging, updating the live database, and deploying. The database is updated before the new version is deployed.
