# Tack: sign in with Google

Status: approved by Afnizar on 2026-12-23.

## Why

Tack knows a browser, not a person. The same reviewer becomes someone new in each browser, anyone with the review link can post under any name, and edit and delete rights hang on a random id in browser storage. Afnizar wants one identity across browsers, protection from spam bots, and clear rules for who can edit and delete.

## What Afnizar decided

- Sign-in with Google is required to do anything except read.
- People show with their Google profile picture.
- Tack runs the sign-in itself (approach 1 below).
- It must stay practical to open-source or sell later. Neither is built now.

He also saw and accepted, before asking for this write-up:

- Only the writer edits a comment. The writer or the project owner deletes it. Anyone signed in resolves, reopens and moves pins. The owner can block people.
- Comments already made from a browser become yours when you sign in there.
- Owners are stored per workspace, and the link to Google is stored apart from the person.
- Only the link to a photo is saved. Emails are visible to the owner only.

Everything else here is a proposal.

## Not in this round

- Private reading. Anyone with the review link can still read every comment.
- Read and unread status across browsers. It stays per browser.
- Typed names for guests, or other sign-in methods.
- Selling features: sign-up, a dashboard, payments, separating customers' Claude tokens.
- Self-service data export or account deletion.
- Block tools in the MCP. Claude's tools and tokens stay as they are.

It has failed if someone loses a half-written comment by signing in, if a prototype can obtain a sign-in for another project, or if old comments disappear.

## Approaches

1. **Tack does it itself (picked).** The Worker talks to Google and keeps people and sessions in D1. No new service, and a session can be limited to one project. The security code is ours to maintain.
2. **A library such as Better Auth in the Worker.** Covers the Google part and makes more methods easier, but expects an app on its own address. The window and the per-project session would still be ours.
3. **A hosted service such as Clerk.** Least security code and free at this size, but reviewers' details sit with another company and changing prototype addresses fit badly.

## What people see

### Signed out

- Pins, threads and the list are readable as today.
- You can write first. Where Post would be, the button is "Continue with Google". The name field is gone everywhere.
- Resolve, Reopen, "Place on page" and "Add reaction" are hidden. Existing reactions show but can't be pressed. Pins can't be dragged.
- The bottom of the comments list shows "Continue with Google" in place of the name row.

### Signing in

```
Click an element, write, press [ Continue with Google ]
  -> small window on Tack's address -> pick a Google account -> it closes
  -> the text is still there, now beside your photo -> Post
```

- Signing in never posts for you.
- While the window is open the button says "Waiting for Google", and pressing it again starts over. Tack does not try to detect a closed window, because browsers report that unreliably here.
- If the browser blocks the window: "Your browser blocked the sign-in window. Allow pop-ups for this page and try again."
- Other tabs on the same address pick up the sign-in or sign-out.
- The button follows Google's branding rules.

### Signed in

- The bottom of the list shows your photo, your name and "Sign out". Names come from Google and can't be edited in Tack.
- Photos replace initials everywhere avatars appear. A missing or failed photo falls back to the coloured initials. Claude keeps its spark.
- A sign-in lasts until 30 days pass without use. Each prototype project and each address needs its own, so a new preview URL asks again.
- If a sign-in ends while you write, the text stays and the button returns.

### Owner

- The owner's menu has Delete on every comment and thread.
- On another person's comment it also has "Block". The confirmation shows their name and email. It isn't offered for Claude, for old comments nobody has claimed, or for owners.
- Under the owner's comments list, "Blocked people" lists name and email with "Unblock". It is hidden when empty.
- A blocked person can still read and sign in, but cannot write anywhere in that workspace: "You can't comment on this project." Their existing comments stay until deleted.

## Who can do what

| Action | Who |
| --- | --- |
| Read | Anyone with the review link |
| Post, reply, react, resolve, reopen, move a pin | Anyone signed in and not blocked |
| Edit a comment | Its writer |
| Delete a comment | Its writer, or an owner |
| Delete a thread | The person who started it, or an owner |
| Block and unblock, see emails | An owner |
| Everything Claude does now | A Claude token, unchanged |

The server enforces every row. Hiding a button is never the protection.

## How sign-in works

1. The widget makes a random secret, opens `/auth/google/start` on Tack's address in a window during the click, and passes the project key, the page's origin and the SHA-256 of the secret. The review code is never in that URL.
2. The Worker checks the project and that the origin is allowed. It saves a sign-in request that expires in 10 minutes, ties it to the window with a short-lived `HttpOnly`, `Secure`, `SameSite=Lax` cookie, and redirects to Google asking for `openid email profile` with `state`, `nonce` and PKCE. The account picker always shows.
3. On `/auth/google/callback` the Worker checks the state and cookie, uses the request once, swaps the code with Google and verifies the ID token with a maintained library: signature, issuer, audience, expiry and nonce, plus a verified email. Google's own tokens are then dropped.
4. The Worker creates or updates the person and returns a page that sends a one-time code to the opening page with `postMessage`, addressed to the exact saved origin. The code lasts 60 seconds and works once.
5. The widget accepts the message only from Tack's origin and from the window it opened. It sends the code and its secret to `POST /v1/session`, which goes through the existing checks (project key, review code, allowed origin).
6. The Worker returns a random session key. It stores only the hash, tied to the person, the project and the origin.

The widget sends the key as `X-Tack-Session` and keeps it in `localStorage` as `tack:session:<project key>`. Signing out ends the session on the server too. The last-used time is written at most once a day.

`/auth` pages are never cached, can't be framed, send no referrer and allow only their own script.

### Errors

- A write without a valid session gets **403** `sign_in_required`; a blocked person gets **403** `blocked`. Neither may be a 401, because the widget treats any 401 as a bad review code and removes itself.
- A read with an invalid session succeeds as signed out.
- A session used from another origin or project counts as invalid.
- The automatic saved-spot refresh is also a write. Signed-out widgets skip it silently.

## Data

All additions; nothing is dropped.

- `users`: id, name, email, picture link, timestamps.
- `identities`: provider, the provider's own id for the person, user id. Unique on provider and that id. People are matched by Google's id, never by email.
- `members`: workspace, user, role. Only `owner` exists now.
- `blocks`: workspace, user, who blocked, when.
- `sessions`: key hash, user, project, origin, created, last used, expires.
- `auth_requests`: the short-lived sign-in requests and one-time codes, as hashes where they are secrets. Expired rows are cleared when a new sign-in starts.
- `authors.user_id` is already there and gets used, with one author per project and user.

A signed-in person's name and picture are kept in `users` and copied to their authors at each sign-in, so a change shows on old comments after their next sign-in. The API's person gains `signedIn` (has an account) and `picture`, which can be null; only `https` links on `googleusercontent.com` are accepted. Names are cut to 60 characters, and an empty one becomes "Someone". `/boot` returns who you are, whether you're an owner, whether you're blocked and whether sign-in is set up. Emails appear only in owner-only responses.

### Claiming old comments

On sign-in, the author tied to that browser in that project is claimed if nobody has claimed it:

- If you have no author in the project yet, that one becomes yours and keeps its id and colour.
- If you do, its threads, comments, reactions and events move to yours in one transaction. If both gave the same reaction, one is kept.

The claimed author then loses its device id, so a second person signing in on a shared computer gets nothing of yours. A device id alone no longer allows any write.

### First owner

`OWNER_EMAIL` is used once: the first person to sign in with that verified email becomes owner of the default workspace, if it has none. After that the `members` table decides and the setting does nothing.

## Settings and self-hosting

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OWNER_EMAIL` are Worker secrets. No address, email or Google detail goes in code.
- If the Google settings are missing, reading still works, the widget says "Sign-in isn't set up on this Tack yet", and `/auth/google/start` names the missing setting.
- The README gets the Google Cloud steps, including the redirect address and publishing the app so it isn't limited to test users. It also updates the reviewer, privacy, security and known limits sections.

## Limits to document

- A script on the prototype can still read the session key and act as that person, in that project only.
- A real person with a Google account can still spam until blocked, and could return with another account.
- Pages with a strict opener policy (`Cross-Origin-Opener-Policy: same-origin`) can't receive the sign-in.
- Plain `http` addresses other than localhost can't sign in, because browsers disable the needed crypto there.
- Google refuses sign-in inside some apps' built-in browsers. Open the link in a normal browser.
- A page whose security policy blocks Google's images shows initials.

## Checks

- **First, before the rest is built:** prove the window can hand a message back after a real Google sign-in in Chrome, Firefox and Safari. If it can't, stop and revisit the design.
- API tests for every row of the permission table, and for reused, expired and mismatched states and codes, wrong origin, wrong project, wrong nonce or audience, and a forged ID token.
- Claiming: first sign-in, second browser, duplicate reactions, shared computer.
- Browser tests use a fake Google server. The setting that points to it is accepted only for localhost.
- A draft survives sign-in, a blocked window, and a session that ends mid-write.
- A separate security review before it goes live.

## Going live

1. Afnizar creates the Google client and saves the three secrets himself.
2. With his OK: apply the migration, then deploy.
3. He signs in first and confirms he is the owner, then the team is told.

Reviewers must sign in from that moment. Rolling back to the old Worker is possible because tables are only added, but claimed comments would no longer be editable from their old browser.

## Left to the builder

- Exact table columns, indexes and route layout beyond the names above.
- Which ID token library, as long as it is maintained and runs in Workers.
- Prompt placement and final styling, using Tack's existing tokens. Afnizar reviews screenshots.
