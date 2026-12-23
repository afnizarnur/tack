# Google Sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a Google sign-in for everything in Tack except reading, with profile pictures, edit and delete rules, and blocking.

**Architecture:** The Worker runs the Google flow in a window on its own address and hands the prototype a one-time code by `postMessage`. The widget swaps it for a session key limited to one person, project and origin. The gate turns that key into a viewer, and every write checks the viewer instead of the device id.

**Tech Stack:** bun workspace, TypeScript, Preact + signals, Hono on Cloudflare Workers, D1 with Drizzle, zod, jose, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-google-sign-in-design.md`

## Global Constraints

- The migration only adds tables, columns and indexes. The only new dependency is `jose` (API, and dev-only in the widget for the fake Google).
- `sign_in_required` and `blocked` are **403**, never 401: the widget treats any 401 as a bad review code and removes itself.
- Lifetimes: sign-in request 10 minutes, one-time code 60 seconds, session 30 days since last use, last-used written at most once a day.
- State, codes, cookie secrets and session keys are stored only as SHA-256 hashes. Google's tokens are never stored or logged.
- Emails appear only in owner-only responses, never in `Person`, `/boot` or the MCP.
- No address, email or Google detail in code or committed config. `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OWNER_EMAIL` are Worker secrets; locally they go in the ignored `packages/api/.dev.vars`.
- MCP tools and tokens behave exactly as before.
- Signing in never posts, reacts or resolves by itself. Text already typed is never lost.
- Exact copy: "Continue with Google", "Waiting for Google", "Sign out", "Block", "Unblock", "Blocked people", "You can't comment on this project.", "Sign-in isn't set up on this Tack yet.", "Your browser blocked the sign-in window. Allow pop-ups for this page and try again."
- Visual values live in `styles.css` as `--tack-*` tokens, light and dark. Every page listener goes through `safe()`.
- Commits are signed. If 1Password refuses, stop and ask Afnizar; never pass `--no-gpg-sign`.
- Don't deploy, push, open a PR or touch the remote database without asking. Never ask for the Google secret in chat.
- Commands run from the repo root. API file: `bun run --cwd packages/api test test/<file>`. Widget file: `bun run --cwd packages/widget test test/<file>`. Browser file: `bun run --cwd packages/widget test:e2e e2e/<file> --project=chromium`.
- The browser suite is expected to fail between Task 4 and Task 6, because the API requires sign-in before the widget offers it.

## Review Focus

1. Two sign-ins open at once, from two tabs or two prototypes: both finish. (Task 3)
2. Two prototypes on one address share a device id: signing in or out on one doesn't claim comments or end the session on the other. (Tasks 3 and 5)
3. A Google account with no name, a very long name or no photo: "Someone", a clean cut at 60 characters, initials. (Task 2)
4. Closing the Google window, then pressing the button again: it works, with no stuck state. (Task 5)
5. Signing out in another tab during a half-typed reply: the text stays, and nothing posts. (Task 6)

## Files

- `packages/shared/src/types.ts`: `Person` fields, `Me`, `SessionInput`, `BlockInput`; `authorName` and `RenameInput` removed.
- New in `packages/api/src/`: `services/google.ts` (talks to Google), `services/users.ts` (people, first owner), `services/sessions.ts` (sign-in requests, codes, sessions), `services/claim.ts` (old comments), `services/blocks.ts`, `routes/auth.ts` (the window's pages).
- Changed in `packages/api/src/`: `env.ts`, `db/schema.ts`, `index.ts`, `lib/errors.ts`, `lib/ids.ts`, `middleware/gate.ts`, `routes/public.ts`, `services/{authors,comments,threads,reactions}.ts`.
- New in `packages/widget/src/`: `sign-in.ts` (window and message), `ui/SignIn.tsx` (button and prompt), `ui/AccountRow.tsx`, `ui/BlockedPeople.tsx`. Removed: `ui/NameRow.tsx`.
- Changed in `packages/widget/src/`: `api.ts`, `storage.ts`, `state.ts`, `main.ts`, `people.ts`, `ui/{App,Composer,ThreadCard,Sidebar,Pins,drag}`, `ui/styles.css`.
- Browser tests: new `e2e/google.ts` (fake Google, port 4180) and `e2e/sign-in.spec.ts`.

---

### Task 1: Prove the window works with real Google

A throwaway check. Nothing from it is committed.

**Files:** one Bun script in the session scratchpad.

- [ ] **Step 1:** Get a Google client ID from Afnizar (web application, redirect address `http://localhost:8787/auth/google/callback`). The secret isn't needed here.
- [ ] **Step 2:** Serve a page on `http://localhost:4173` whose button opens `about:blank` with `window.open('about:blank', 'tack-sign-in', 'popup,width=480,height=640')`, then points it at `http://localhost:8787/auth/google/start`. That route redirects to Google with `prompt=select_account`. The callback route sends `{ type: 'tack:signed-in', code: 'test' }` to `window.opener` with target `http://localhost:4173` and closes. The page shows whether the message arrived and whether `event.source` is the window it opened.
- [ ] **Step 3:** Afnizar signs in once each in Chrome, Firefox and Safari. Pass: all three show the message, with a matching source. **If any fails, stop and go back to the spec.**

### Task 2: People, authors and first owner

**Files:** Modify shared `types.ts`; API `env.ts`, `db/schema.ts`, `services/authors.ts`, `threads.ts`, `comments.ts`, `reactions.ts`. Create `services/users.ts`, a generated migration. Test: new `packages/api/test/users.test.ts`, updated expectations in existing tests.

**Interfaces, produces:**
- Tables. `users(id, name, email, picture, createdAt, updatedAt)`; `identities(id, provider, subject, userId, createdAt)` unique on provider + subject; `members(workspaceId, userId, role, createdAt)` and `blocks(workspaceId, userId, blockedBy, createdAt)`, each unique on workspace + user; `sessions(id, hash unique, userId, projectId, origin, createdAt, lastUsedAt, expiresAt)`; `authRequests(id, stateHash unique, cookieHash, projectId, origin, challenge, nonce, createdAt, expiresAt, usedAt, userId, codeHash unique, codeExpiresAt)`. `authors` gains `picture` and a unique index on `userId, projectId`.
- `Person = { id, name, isAgent, picture: string | null, signedIn: boolean }`.
- `toPerson(id: string, row: { name: string | null; tokenId: string | null; picture: string | null; userId: string | null } | null): Person` replaces the three-argument version everywhere, and `AuthorRef` becomes `Person`.
- `type GoogleProfile = { subject: string; email: string; name: string; picture: string | null }`
- `signInUser(env: Env, profile: GoogleProfile): Promise<{ id: string; name: string; picture: string | null }>`: finds by Google's id, creates or updates, copies name and picture to that user's authors, then makes the first owner.
- `isOwner(env: Env, workspaceId: string, userId: string): Promise<boolean>`

- [ ] **Step 1: Write failing tests** in `users.test.ts`:
  - same subject with a new email and name: one user, updated, and the author's name and picture on an old comment change too
  - different subject with the same email: two users
  - name `''` or spaces becomes `Someone`; 80 emoji are cut to at most 60 characters without splitting one
  - picture kept for `https://lh3.googleusercontent.com/a/x`; null for `http://…`, `https://googleusercontent.com.evil.test/x` and `javascript:…`
  - `OWNER_EMAIL='Owner@Example.com'`: `owner@example.com` becomes owner of `default`; a second user given that email later does not; with the setting empty nobody does
- [ ] **Step 2:** Run `users.test.ts`. Expected: FAIL, module missing.
- [ ] **Step 3:** Change the schema, run `bun run --cwd packages/api generate`, and read the SQL: only `CREATE` and `ALTER TABLE … ADD`. Implement the interfaces. The first-owner insert is one `INSERT … SELECT … WHERE NOT EXISTS`, so two sign-ins can't both win.
- [ ] **Step 4:** Add `picture: null, signedIn: false` to person expectations in existing tests. Run `bun run --cwd packages/api test` and `bun run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): add people, owners and profile pictures`.

### Task 3: The sign-in flow

**Files:** Create `services/google.ts`, `services/sessions.ts`, `services/claim.ts`, `routes/auth.ts`. Modify `index.ts`, `lib/ids.ts`, `middleware/gate.ts`, `routes/public.ts`, shared `types.ts`. Test: new `google.test.ts`, `auth.test.ts`, `claim.test.ts`; `helpers.ts`.

**Interfaces:**
- Consumes: `signInUser`, `isOwner`, `GoogleProfile`.
- Produces, Google: `missingSettings(env): string[]`; `googleUrl(env, input: { redirectUri; state; nonce; verifier }): Promise<string>`; `profileFromCode(env, input: { code; redirectUri; nonce; verifier }): Promise<GoogleProfile>`. Endpoints are Google's, unless `GOOGLE_TEST_BASE` is set; a base whose host isn't `localhost` throws.
- Produces, sessions: `createSession(env, input: { userId; projectId; origin }): Promise<string>` returning `ts_` plus 43 random characters; `endSession(env, key): Promise<void>`; `findViewer(env, key, project: ProjectRow, origin: string | undefined): Promise<Viewer | null>`; `type Viewer = { userId: string; name: string; picture: string | null; isOwner: boolean; isBlocked: boolean }`.
- Produces, claim: `claimAuthor(env, input: { projectId; deviceId; user: { id; name; picture } }): Promise<Person>`, which always returns the user's author in that project.
- Produces, routes: `GET /auth/google/start?key&origin&challenge`, `GET /auth/google/callback`, `POST /v1/session` with `SessionInput = { code: string; secret: string }` returning `{ sessionKey: string; me: Me }`, `DELETE /v1/session` returning 204.
- Produces, shared: `Me = { id: string; name: string; picture: string | null; isOwner: boolean; isBlocked: boolean }`, where `id` is the author id. `GateVariables` gains `viewer: Viewer | null`. `/boot` returns `{ project, me: Me | null, signIn: 'ready' | 'unavailable' }`.
- Produces, test helper: `signIn(project, opts?: { email?; name?; origin?; device?; owner?: boolean }): Promise<{ headers: Record<string, string>; userId: string; authorId: string }>`, built on the services. `headersFor` accepts `session`.

Decisions the signatures don't show:
- State is `<request id>.<random 43>`. The cookie is `tack_auth_<request id>`, path `/auth`, `HttpOnly`, `SameSite=Lax`, 10 minutes, `Secure` whenever the request is `https`. Its value is also Google's PKCE verifier, so the database never holds it. A cookie per request is what lets two sign-ins run at once.
- The callback spends the request with one `UPDATE … WHERE used_at IS NULL AND expires_at > now … RETURNING`. The code is spent with one `DELETE … RETURNING` that also matches project, origin and `challenge = base64url(sha256(secret))`.
- The callback page holds its result in `<script type="application/json" id="tack-result">`, with `<` escaped, and one nonce script posts it to the saved origin and closes. Payload: `{ type: 'tack:signed-in', code }` or `{ type: 'tack:sign-in-failed', reason: 'cancelled' | 'failed' }`. With no opener it says "Sign-in couldn't reach your prototype. Close this window and try again."
- `/auth` headers: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, CSP `default-src 'none'` plus the nonce for script and style, `frame-ancestors 'none'`, `base-uri 'none'`. No `Cross-Origin-Opener-Policy`: it would cut the link to the prototype.
- `/auth/*` uses `IP_LIMITER`. `X-Tack-Session` joins the CORS allowed headers. The gate checks the key on reads and writes.
- Claiming only takes an author with that device, no user and no token, and clears its device id. Merging is one `d.batch`: delete duplicate reactions, repoint `threads.created_by`, `threads.resolved_by`, `comments.author_id`, `events.actor_id` and `reactions.author_id`, delete the old author.

- [ ] **Step 1: Write failing tests.** Fake Google by stubbing `fetch` with a test RSA key made with jose.
  - `google.test.ts`: a good token gives the profile. Rejected: wrong key, `alg: none`, wrong audience, wrong issuer, expired, wrong nonce, `email_verified: false`. A non-localhost test base throws.
  - `auth.test.ts`, start: unknown key 404; an origin not allowed 403; a missing setting shows a page naming it; success redirects with scope `openid email profile`, `prompt=select_account`, `code_challenge_method=S256`; the review code appears nowhere.
  - `auth.test.ts`, callback: missing cookie, another request's cookie, reused state and expired state all fail with no message to any origin; Google's `error=access_denied` sends `cancelled`; two interleaved sign-ins both succeed.
  - `auth.test.ts`, session: works once; the second use, a wrong secret, another project, another origin and 61 seconds later all return 400 `invalid_input`; the stored hash isn't the key.
  - `auth.test.ts`, viewer: `/boot` gives `me` with a good key and `me: null` with status 200 for a bad key, another origin, another project, after `DELETE /v1/session`, and after 30 idle days; day 29 use extends it; two reads in one day write once; no response contains the email.
  - `claim.test.ts`: first sign-in keeps the author id; a second device merges threads, comments, events and resolves; the same reaction from both is kept once; a second person on the same device claims nothing; the same device id in another project is untouched.
- [ ] **Step 2:** Run the three files. Expected: FAIL, modules missing.
- [ ] **Step 3:** Add `jose` to the API with bun 1.5.0 and implement the interfaces.
- [ ] **Step 4:** Run `bun run --cwd packages/api test` and `bun run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): sign in with Google`.

### Task 4: Who can do what

**Files:** Create `services/blocks.ts`. Modify `lib/errors.ts`, `middleware/gate.ts`, `routes/public.ts`, `services/{authors,comments,threads,reactions}.ts`, shared `types.ts`. Test: new `permissions.test.ts`, `blocks.test.ts`; existing API tests move to `signIn`.

**Interfaces:**
- Consumes: `Viewer`, `signIn` helper, `isOwner`.
- Produces: `Actor = { kind: 'user'; userId: string; name: string; picture: string | null; isOwner: boolean } | { kind: 'token'; tokenId: string; ownerName: string }`. `findDeviceAuthor` is replaced by `findUserAuthor(env, projectId, userId): Promise<Person | null>`.
- Produces, owner-only routes, 403 `not_yours` for anyone else: `GET /v1/people/:authorId` returning `{ id, name, email }`; `GET /v1/blocks` returning `{ blocked: { userId, name, picture, email }[] }`; `POST /v1/blocks` with `BlockInput = { authorId: string }`, 204; `DELETE /v1/blocks/:userId`, 204.
- Produces: errors `sign_in_required` and `blocked`, both 403. `PATCH /v1/me` is removed. Write inputs no longer take `authorName`; an old widget's extra field is ignored.

- [ ] **Step 1: Write failing tests.**
  - `permissions.test.ts` is a table over every write route in `public.ts` (including spot refresh and saved changes) and five callers: signed out with a device id, writer, another signed-in person, owner, blocked writer. Signed out is always 403 `sign_in_required`; blocked always 403 `blocked`. Edit: writer only, so the owner gets 403 `not_yours`. Delete comment or thread: writer or owner. The rest: anyone signed in. All five can read.
  - The owner can delete Claude's comment and an unclaimed old comment. An owner of another workspace gets `not_yours`.
  - `blocks.test.ts`: blocking stops writes in every project of the workspace and in none of another; unblocking restores them; blocking yourself, an owner, Claude or an unclaimed author is 400 `invalid_input`; repeating a block is 204.
  - The write limit counts per user when signed in, whatever the device or IP.
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3:** Implement. The sign-in and blocked checks live in the gate, for every method except `GET`, exempting only `/v1/session`, so a new write route is protected by default.
- [ ] **Step 4:** Move the existing API tests to `signIn`, keeping what each one checks; `mcp.test.ts` changes only where it seeds reviewer comments. Run `bun run --cwd packages/api test`, `bun run --cwd packages/shared test`, and `bun run --cwd packages/api typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): require sign-in to write and let owners delete and block`.

### Task 5: Widget sign-in, without the look

**Files:** Create `packages/widget/src/sign-in.ts`. Modify `api.ts`, `storage.ts`, `state.ts`, `main.ts`. Test: new `test/sign-in.test.ts`; `api.test.ts`, `storage.test.ts`, `state.test.ts`.

**Interfaces:**
- Consumes: the routes and `Me` above.
- Produces: `openSignIn(input: { apiBase: string; projectKey: string }): Promise<SignInResult>` with `SignInResult = { ok: true; code: string; secret: string } | { ok: false; reason: 'blocked' | 'cancelled' | 'failed' | 'replaced' | 'insecure' }`.
- Produces, storage: `sessionKey(projectKey): string | null`, `setSessionKey(projectKey, value: string | null): void`. `name` and `setName` are removed.
- Produces, state: `me: Signal<Me | null>`, `signIn: Signal<'ready' | 'unavailable'>`, `signingIn: Signal<boolean>`, `signInError: Signal<string | null>`, `canWrite: ReadonlySignal<boolean>`, `startSignIn(): Promise<boolean>`, `signOut(): Promise<void>`, `reloadMe(): Promise<void>`. `reply(body)`, `resolve()`, `reopen()`, `react(commentId, emoji)` and `submitDraft(body)` lose their name argument. `rename` and the `name` signal are removed.

Decisions:
- The window opens on `about:blank` inside the click, named `tack-sign-in`, then gets its address once the challenge is ready. A second call reuses that window and settles the first as `replaced`, which shows no error.
- A message counts only when `event.origin` is the API's origin and `event.source` is that window. Closing the window is not detected; the button stays usable.
- `insecure` means `crypto.subtle` is missing: "Sign-in needs a secure (https) address."
- After sign-in: save the key, set `me`, then refresh the list and the open thread, because claiming can change author ids.
- A 403 `sign_in_required` on a write clears the key and `me`. A 403 `blocked` sets `me.isBlocked`. Both keep drafts.
- A `storage` event on this project's session key calls `reloadMe`. `refreshSpot` does nothing unless `canWrite`.

- [ ] **Step 1: Write failing tests:** a message from the wrong origin or wrong window is ignored; a blocked window gives `blocked`; two calls settle the first as `replaced` and the second succeeds; closing then retrying succeeds; the request carries `X-Tack-Session` only when a key exists; signing out for project A leaves project B's key; a composer draft, a reply and an edit survive sign-in, sign-out, `sign_in_required` and `blocked`; nothing is posted by signing in; `refreshSpot` sends nothing when signed out; `/boot` with `me: null` clears a stale key.
- [ ] **Step 2:** Run the four files. Expected: FAIL.
- [ ] **Step 3:** Implement. Make the smallest edits in the UI files that keep them compiling; Task 6 designs them.
- [ ] **Step 4:** Run `bun run --cwd packages/widget test` and `bun run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(widget): sign in through a window and keep a session`.

### Task 6: What reviewers see

**Files:** Create `ui/SignIn.tsx`, `ui/AccountRow.tsx`, `e2e/google.ts`, `e2e/sign-in.spec.ts`. Delete `ui/NameRow.tsx`. Modify `people.ts`, `ui/{Composer,ThreadCard,Sidebar,Pins,App}.tsx`, `ui/drag.ts`, `ui/styles.css`, `e2e/helpers.ts`, `playwright.config.ts`, `packages/api/wrangler.e2e.jsonc`, existing specs and `e2e/shots.ts`.

**Interfaces:**
- Consumes: the state from Task 5.
- Produces: `SignInButton({ state })` with Google's logo, following Google's branding rules; `SignInPrompt({ state, text }: { state: State; text: string })`; `AccountRow({ state })`. `Avatar` takes `picture` from its person.
- Produces, tests: the fake Google serves `/auth` (an email field and a Continue button, plus `/auth/approve` for direct calls), `/token` (checks PKCE) and `/certs`. `openWithReview` and `openAsSecondPerson` gain `as?: string | null`: a fresh signed-in person by default, `null` for signed out. `apiClient(request, project, email?)` signs in over HTTP. The e2e owner is `owner@example.com`.

Behaviour:
- Composer and reply: the text field always works. Signed out, "Continue with Google" sits where Post or Send would be; Cmd+Enter or Enter moves focus to it. While waiting it reads "Waiting for Google" and can be pressed again. After signing in, focus returns to the text.
- Signed out, react, resolve, reopen and "Place on page" open `SignInPrompt` in the card with "Sign in to react.", "Sign in to resolve this.", "Sign in to reopen this." or "Sign in to move this pin.". Pins don't drag.
- Blocked: the composer and reply area show "You can't comment on this project." with no send button. Tools that write are hidden.
- `signIn` is `unavailable`: "Sign-in isn't set up on this Tack yet." replaces the button.
- Photos use `referrerpolicy="no-referrer"` and empty `alt`. On error they fall back to initials. Muted and 20 or 28 px sizes work as before, in pins too.

- [ ] **Step 1: Write failing browser tests** in `sign-in.spec.ts`: write, sign in, text still there, Post, photo and name show; cancel at Google shows no lost text; two pages in one browser both become signed in, then both signed out, with a half-typed reply kept in the other and not posted; signed-out drag doesn't move a pin; each prompt text; a failed image shows initials; the session ends mid-write (delete it through the API), the text stays and the button returns; the same person in a second browser can edit their earlier comment.
- [ ] **Step 2:** Run `sign-in.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Build the fake Google and test helpers, then the UI.
- [ ] **Step 4:** Update existing specs: drop the name field steps, keep what each one checks. Run `bun run test:e2e` (Chromium, Firefox and touch) and `bun run test`. Expected: PASS.
- [ ] **Step 5:** Take screenshots with `bun run --cwd packages/widget shots`: composer signed out, waiting and signed in; thread with photos; a prompt; the account row; light, dark and phone. Fix obvious flaws.
- [ ] **Step 6:** Commit `feat(widget): continue with Google and show profile pictures`. **Show Afnizar the screenshots before Task 7.**

### Task 7: Owner tools

**Files:** Create `ui/BlockedPeople.tsx`. Modify `api.ts`, `state.ts`, `ui/ThreadCard.tsx`, `ui/Sidebar.tsx`, `ui/styles.css`. Test: `state.test.ts`, new `e2e/owner.spec.ts`.

**Interfaces:**
- Consumes: the owner routes from Task 4, `Me.isOwner`, `Person.signedIn`.
- Produces, api: `person(authorId)`, `blocked()`, `block(authorId)`, `unblock(userId)`. State: `blockedPeople: Signal<BlockedPerson[]>`, loaded when an owner opens the list, plus `block` and `unblock`, which reload it.

Behaviour:
- Delete shows on every comment and in every thread menu for an owner. Edit stays writer-only.
- "Block" is a tool on a comment whose author is `signedIn` and isn't you. Its `ConfirmRow` reads "Block {name} ({email})? They can still read." and waits for the email before it can be confirmed.
- "Blocked people" sits under the list, hidden when empty, one row each with photo, name, email and "Unblock".

- [ ] **Step 1: Write failing browser tests:** the owner deletes someone else's comment and thread; a non-owner sees neither tool; Block is absent on Claude's, the owner's and an unclaimed comment; blocking a fresh person shows them the blocked message on their next attempt, with their text kept; Unblock lets them post.
- [ ] **Step 2:** Run `owner.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement, then run `owner.spec.ts` and `state.test.ts`. Expected: PASS.
- [ ] **Step 4:** Commit `feat(widget): owners can delete and block`.

### Task 8: Docs, security review and full check

**Files:** `README.md`; fixes the review calls for.

- [ ] **Step 1:** README: Google Cloud steps (consent screen, web client, redirect address `https://<your-tack-address>/auth/google/callback`, publishing the app), the three secrets with `wrangler secret put`, `.dev.vars` for local work, and the first-owner rule. Update the reviewer, privacy and security sections, and add every item under the spec's "Limits to document".
- [ ] **Step 2:** Run `bun run lint`, `bun run typecheck`, `bun run test` and `bun run test:e2e`. Expected: all PASS.
- [ ] **Step 3:** A separate security review of the whole branch: the sign-in window, codes, sessions, claiming and the permission table. Fix what it confirms, each fix with a test.
- [ ] **Step 4:** With a local Worker and Afnizar's real Google client in `.dev.vars`, he signs in on a local prototype in Chrome, Firefox and Safari.
- [ ] **Step 5:** Commit `docs: Google sign-in setup, privacy and limits`. Stop there. Pushing, the PR, the remote migration, the secrets and the deploy each wait for Afnizar, in the order under the spec's "Going live".
