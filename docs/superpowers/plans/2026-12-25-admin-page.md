# Admin Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give whoever runs a Tack one page, `/admin`, that lists their prototypes with working review links and looks after the people they invited.

**Architecture:** The Worker renders the page as HTML, like the invite pages. It signs the host in through the Google callback every Tack already has and keeps the session in its own cookie. Each project gains a saved address, set by the assistant, so its review link works before the first comment.

**Tech Stack:** bun workspace, TypeScript, Hono on Cloudflare Workers, D1 with Drizzle, zod, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-admin-page-design.md`. Look and order: `docs/design/admin-mockup/index.html`, layout A, all three samples.

## Global Constraints

- One database change: a nullable `address` column on `projects`. No new dependency.
- Only the owner of the `default` space gets in. Nothing is saved about anyone who is refused.
- The page never contains an invited person's comment text, addresses, review codes or review links, and never any comment text of the host's.
- The review code is only added to an address the project allows at that moment.
- `/admin/whoami` and `/admin/projects` keep their bearer token check and their answers, apart from the new project fields.
- Host session: 7 days, fixed. Cookie `__Host-tack_admin` on https, `tack_admin` on http, `HttpOnly`, `SameSite=Lax`, `Path=/`. Only its SHA-256 hash is stored.
- Every page is `no-store`, cannot be framed, is limited by IP and escapes every value. Every change is a POST that passes `sentFromHere`.
- Works without scripts, except the copy buttons, which stay hidden until the script shows them.
- **The draft.** Uncommitted files on the branch `admin-page` came before the design. Each task names the draft files it starts from. Change them to match the task; do not keep anything the spec does not ask for.
- The working tree holds draft files for later tasks, so the whole suite may fail between tasks. Run the files each task names. The full suite runs in Task 6.
- Commit with GitButler (`but`, load the `gitbutler` skill) on the branch `admin-page`, and only the files of the task. If signing is refused, stop and ask Afnizar.
- Do not push, open a PR, merge, deploy or touch the remote database without Afnizar's OK.
- From the repo root. API file: `cd packages/api && bunx vitest run test/<file>`. Shared: `bun run --cwd packages/shared test`. Browser: `bun run --cwd packages/widget test:e2e e2e/<file> --project=chromium`. Types and lint: `bun run typecheck && bun run lint`.

## Review Focus

1. Two prototypes on one domain, such as `p.example.com/a/` and `p.example.com/b/`: each row opens its own. (Task 3)
2. The sign-in runs out while the page is open, then the host presses a button: nothing changes, and the page says to sign in again. (Task 4)
3. An address with its own query or a `#/` route: the review code goes in the query, before the hash, and nothing else is lost. (Task 1)
4. More than 100 projects: the page still loads, although D1 takes at most 100 values in one query. (Task 3)
5. An 80-letter name without spaces, on a phone: the row wraps and the page does not scroll sideways. (Task 6)

## Files

- New in `packages/shared/src/`: `review-link.ts` (reading and adding link parameters).
- New in `packages/api/src/`: `lib/page.ts` (page shell shared with invites), `lib/host-cookie.ts`, `services/host.ts` (who the host is), `services/overview.ts` (what the page shows), `routes/admin.ts` (sign-in page, actions), `routes/admin-view.ts` (HTML and style of the signed-in page).
- Changed in `packages/api/src/`: `db/schema.ts`, `index.ts`, `mcp.ts`, `routes/{auth,invite}.ts`, `services/{projects,sessions,users}.ts`.
- Changed elsewhere: `packages/shared/src/{index,origins}.ts`, `packages/shared/package.json`, `packages/widget/src/loader-lib.ts`, `packages/api/scripts/{setup-lib,seed-local}.ts`, `docs/{setup,self-hosting,assistant,privacy-and-security,known-limits}.md`.

---

### Task 1: Save a project's address

**Files:**
- Create: `packages/shared/src/review-link.ts`, `packages/shared/test/review-link.test.ts`, `packages/api/migrations/0005_*.sql` (generated)
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/origins.ts`, `packages/shared/package.json`, `packages/widget/src/loader-lib.ts`, `packages/api/src/db/schema.ts`, `packages/api/src/services/projects.ts`, `packages/api/src/mcp.ts`, `packages/api/src/index.ts`
- Test: `packages/api/test/projects.test.ts`, `packages/api/test/token.test.ts`

**Interfaces — Produces:**
- `review-link.ts`: `takeReviewCode` and `takeThreadId`, moved unchanged from `loader-lib.ts` with their private helpers; `cleanAddress(href: string): string`; `withReviewCode(address: string, code: string): string`
- `origins.ts`: `isLocalAddress(url: string): boolean`
- `projects.ts`: `ProjectRow['address']: string | null`; `reviewLinkFor(project: Pick<ProjectRow, 'reviewCode' | 'allowedOrigins'>, address: string | null): string | null`

- [ ] **Before Step 1:** commit the spec, this plan and `docs/design/admin-mockup/` as `docs: design and plan the admin page`.
- [ ] **Step 1: Write the failing shared tests**

```ts
test('cleans an address', () => {
  expect(cleanAddress('https://p.example.com/a/?v=2&review=abc&tack=t1#top')).toBe('https://p.example.com/a/?v=2')
  expect(cleanAddress('https://p.example.com/a/?review=abc#/settings')).toBe('https://p.example.com/a/#/settings')
})
test('adds the review code before the hash', () => {
  expect(withReviewCode('https://p.example.com/a/', 'c1')).toBe('https://p.example.com/a/?review=c1')
  expect(withReviewCode('https://p.example.com/?v=2#/settings', 'c1')).toBe('https://p.example.com/?v=2&review=c1#/settings')
})
test('knows a local address', () => {
  for (const url of ['http://localhost:3000/', 'http://127.0.0.1/', 'http://[::1]:80/', 'http://app.localhost/']) expect(isLocalAddress(url)).toBe(true)
  expect(isLocalAddress('https://localhost.example.com/')).toBe(false)
})
```

- [ ] **Step 2:** Run `bun run --cwd packages/shared test`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `cleanAddress` drops the review code, the thread id, and a hash that does not start with `#/`. Add `"./review-link"` to the package's `exports`. `loader-lib.ts` re-exports the two moved functions from `@tack/shared/review-link`, not from the index, so zod stays out of the loader. `originAllowed` keeps its behaviour.
- [ ] **Step 4:** Run the shared tests, then `cd packages/widget && bunx vitest run test/loader.test.ts test/link.test.ts`. Expected: PASS.
- [ ] **Step 5: Write the failing API tests** in `projects.test.ts`, with `allowedOrigins: ['https://p.example.com']`:

| Case | Expected |
| --- | --- |
| create with `https://p.example.com/shop/?review=old` | `address` is `https://p.example.com/shop/` |
| create without an address | `address` is `null`, `reviewLink` is `null` |
| `https://other.com/`, `http://localhost:3000/`, `ftp://p.example.com/`, `https://me:pw@p.example.com/`, `nope`, 2,001 characters | rejects with `{ code: 'invalid_input', status: 400 }`, on create and on update |
| update with only `address` | checked against the saved `allowedOrigins` |
| update with `address` and new `allowedOrigins` | checked against the new list |
| update with `address: null` | cleared |
| update with only `name` | `address` unchanged |
| `allowedOrigins` replaced so the saved address no longer fits | `address` is kept, `reviewLink` is `null` |

  In `token.test.ts`: `POST /admin/projects` with `address` answers 201 with `reviewLink: 'https://p.example.com/shop/?review=<code>'`. Also through `runTool`: `create_project`, `update_project` and `list_projects` return `reviewLink`, and a project of another space still answers `not_found`.
- [ ] **Step 6:** Run both files. Expected: FAIL.
- [ ] **Step 7: Implement.** Add `address: text('address')` to `projects` and run `bun run --cwd packages/api generate`. The migration must be exactly one `ALTER TABLE ... ADD`. `createProject` takes `address?: string`; `updateProject` takes `address?: string | null`. `reviewLinkFor` returns null when there is no address or `originAllowed` refuses it. `withSetup` adds `reviewLink: reviewLinkFor(project, project.address)`. Tool descriptions, as written:
  - `create_project`, added: "Pass address, the full URL of the page reviewers should start on, with its path, such as https://example.com/shop/. It must be on one of the allowed origins and not localhost. Then the answer has a complete reviewLink to share."
  - `update_project`, added: "Set address to change the page the review link opens, or to null to clear it."
  - `list_projects`: add "address, review link" to its list.
- [ ] **Step 8:** Run `projects.test.ts`, `token.test.ts`, `spaces.test.ts` and `mcp.test.ts`. Expected: PASS.
- [ ] **Step 9: Commit** `feat(api): save a project's address so its review link is complete`

### Task 2: Sign the host in

**Files:**
- Create: `packages/api/src/lib/page.ts`, `packages/api/src/lib/host-cookie.ts`, `packages/api/src/services/host.ts`, `packages/api/src/routes/admin.ts`
- Modify: `packages/api/src/routes/auth.ts`, `packages/api/src/routes/invite.ts`, `packages/api/src/services/sessions.ts`, `packages/api/src/services/users.ts`, `packages/api/src/index.ts`
- Test: `packages/api/test/admin.test.ts`

All of these exist as drafts. In this task `/admin` shows only the host's name and "Sign out" when signed in, so move the draft's listing and actions out until Tasks 3 and 4.

**Interfaces — Produces:**
- `page(c, { title, body, status?, form?, script?, style?, top? })`, `block(id, label, text)`, `day(time)`, `originOf(c)`, `sentFromHere(c)`, types `Ctx`, `Html`
- `ADMIN_PAGE = 'admin'`, `HOST_SESSION_SECONDS = 604800`, `signInHost(env, profile, origin): Promise<string | null>`, `findHost(env, key, origin): Promise<{ name: string; email: string } | null>`
- `adminUrl(notice?: AdminNotice): string`, `keepHostSession(c, key)`, `hostSessionKey(c): string`, `dropHostSession(c)`
- `hostOnly` middleware in `routes/admin.ts`

- [ ] **Step 1: Check the draft tests** in `admin.test.ts` under "signing in" and "the sign-in" against this list. Each is one test; add what is missing:
  - `/auth/google/admin` sends `redirect_uri` `http://tack.test/auth/google/callback`
  - the owner gets `/admin` and a cookie with the attributes above, and the key is not in the database
  - a stranger gets `/admin?notice=not-host`, no cookie, and `users`, `identities`, `members` and `sessions` stay empty
  - the owner of an invited space, and the owner email after someone else owns the space, are refused
  - the owner is still let in after their Google email changes
  - cancelled and failed sign-ins come back with `notice=cancelled` and `notice=failed`
  - missing Google settings: the page names `bun run setup`, and `/auth/google/admin` goes to `/admin`
  - the session ends after 7 days, on signing out, and when the owner is removed from `members`
  - the host's key does nothing on `/v1/boot`, a prototype's key does nothing on `/admin`, and the cookie answers 401 on `/admin/whoami` and `/admin/projects`
- [ ] **Step 2:** Add one test: `GET /admin/` goes to `/admin` instead of answering with the token error. Run the file. Expected: that test FAILS.
- [ ] **Step 3: Implement** the redirect, and trim the draft to this task. `ADMIN_PAGE` stands where a project id would be in `sessions` and `auth_requests`; project ids are UUIDs, so they cannot meet. `adminRoutes` is mounted before `app.use('/admin/*', requireToken)`, and `privatePage` is applied path by path so it does not touch the token routes.
- [ ] **Step 4:** Run `admin.test.ts`, `auth.test.ts`, `invites.test.ts`, `space-care.test.ts`, `token.test.ts` and `limits.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): let whoever runs a Tack sign in at /admin`

### Task 3: Your prototypes

**Files:**
- Create: `packages/api/src/services/overview.ts` (draft exists), `packages/api/src/routes/admin-view.ts`
- Modify: `packages/api/src/routes/admin.ts`, `packages/api/src/routes/invite.ts` (export `setupPrompt`), `packages/api/src/lib/page.ts`
- Test: `packages/api/test/overview.test.ts`, `packages/api/test/admin.test.ts`

**Interfaces:**
- Consumes: `reviewLinkFor`, `cleanAddress`, `isLocalAddress` (Task 1); `page`, `findHost` (Task 2)
- Produces:

```ts
type Prototype = { id: string; name: string; allowedOrigins: string[]; open: number; lastActivityAt: number | null; link: string | null }
function getPrototypes(env: Env): Promise<Prototype[]>
function ago(time: number, now?: number): string          // admin-view.ts
function adminBody(input: { prototypes: Prototype[]; origin: string }): Html
```

- [ ] **Step 1: Write the failing tests** in `overview.test.ts`:
  - order: latest activity first, then projects without comments, newest first
  - `open` ignores resolved and deleted threads, and `lastActivityAt` ignores deleted ones
  - only projects of `default` are returned
  - 150 projects are all returned
  - `link`, for a project that allows `https://p.example.com`:

| Saved address | Thread pages, newest first | `link` |
| --- | --- | --- |
| `https://p.example.com/a/` | `https://p.example.com/b/` | `https://p.example.com/a/?review=<code>` |
| `https://gone.example.com/` (no longer allowed) | `https://p.example.com/b/` | `https://p.example.com/b/?review=<code>` |
| none | `http://localhost:3000/x`, `https://p.example.com/b/?v=2#/s` | `https://p.example.com/b/?v=2&review=<code>#/s` |
| none | `https://evil.example/`, `https://p.example.com/b/` | `https://p.example.com/b/?review=<code>` |
| none | only a deleted thread, or none | `null` |

  - two projects that both allow `https://p.example.com`, saved as `/a/` and `/b/`, each get their own link
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement `getPrototypes`.** No query may take a list of project ids. For the pages, one query with `row_number() over (partition by project_id order by created_at desc)` keeps the 20 newest threads per project that are not deleted. The first page that is not local and gives a `reviewLinkFor(project, cleanAddress(page))` wins.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5: Write the failing page tests** in `admin.test.ts`, replacing the draft's listing test:
  - contains `8 open comments on 3 of 5` for that data, `1 open comment on 1 of 1`, and `No open comments` at zero
  - a row with a link has an `Open` link with `target="_blank" rel="noopener noreferrer"` and a hidden `Copy link` button
  - a row without one has no `Open`, and says `Ask your assistant to save its address`
  - no projects: `Add your first prototype` and the text of `setupPrompt(origin)`
  - a comment body is not in the page, and a project named `<img src=x>` is escaped
  - `ago`: `just now`, `5 minutes ago`, `yesterday`, and `15 November 2026` after 30 days
- [ ] **Step 6: Implement** `adminBody` and its style to match layout A: heading `Your prototypes`, pin filled or outlined with a text label for screen readers (`5 open comments`), name, then address and last activity, buttons on the right, column up to 760 px, buttons below the name under 640 px. The address shown is the link's host and path, or the allowed addresses. Colours come from the landing page, light and dark. Change the copy script in `page.ts` so a button can carry its text in `data-copy-text` as well as point to a block; invite pages keep working.
- [ ] **Step 7:** Run `overview.test.ts`, `admin.test.ts` and `invites.test.ts`. Expected: PASS.
- [ ] **Step 8: Commit** `feat(api): list your prototypes on the admin page`

### Task 4: People

**Files:**
- Modify: `packages/api/src/services/overview.ts`, `packages/api/src/routes/admin.ts`, `packages/api/src/routes/admin-view.ts`, `packages/api/src/lib/host-cookie.ts` (notices)
- Test: `packages/api/test/overview.test.ts`, `packages/api/test/admin.test.ts`

**Interfaces:**
- Consumes: `createInvite`, `createTokenLink`, `pauseSpace`, `revokeInvite` as they are; `hostOnly` (Task 2)
- Produces:

```ts
type Person = { inviteId: string; name: string; email: string; paused: boolean; hasToken: boolean; projects: { name: string; open: number; lastActivityAt: number | null }[] }
type WaitingLink = { id: string; name: string; email: string; tokenLink: boolean; expiresAt: number }
function getPeople(env: Env): Promise<{ people: Person[]; waiting: WaitingLink[] }>
```

  `adminBody` also takes `people` and `waiting`. Routes: `POST /admin/invites`, and `POST /admin/invites/:id/:action` with `token-link`, `pause`, `resume`, `end-token`, `cancel`.

- [ ] **Step 1: Write the failing service tests:**
  - one accepted invite gives one person with their projects and counts; after a token link is used there is still one, with the first invite's id
  - `hasToken` is false after `revokeInvite`, and true again after a new token link is accepted
  - `waiting` holds new invites and token links, not accepted, expired, cancelled or replaced ones
  - an invited person without projects has `projects: []`
- [ ] **Step 2:** Run them, see them FAIL, implement `getPeople`, see them PASS. A person is a space other than `default`, joined to the invite that made it (`for_workspace_id` is null).
- [ ] **Step 3: Write the failing page tests.** Keep the draft's action tests, with `end-token` for `end-tokens`, and add:
  - nobody and nothing waiting: `Nobody else is on your Tack.` and `Invite someone`
  - an invited project's comment text, address, review code and any link to it are not in the page
  - `Paused` hides the `No active token` tag, and `End token` is only there when `hasToken` is true
  - a person without projects shows `0 prototypes`
  - a press with an ended session changes nothing and goes to `/admin?notice=signed-out-first`, which says `You were signed out, so nothing changed. Sign in and try again.`
  - cancelling a link that was accepted a moment before gives `notice=token-ended`
  - a press from `https://sister.tack.test`, with `Origin: null` and `Sec-Fetch-Site: same-site`, or with neither header, answers 403 and changes nothing
- [ ] **Step 4: Implement** the section to match layout A: rows that open with `<details>`, actions inside with the exact lines from the spec's table, waiting rows with `Cancel link`, and the invite form. A new invite or token link answers with a page that shows the link once, with a copy button and "Anyone who has it can use it, so send it privately." The other actions go back with a 303 and a notice from a fixed list; an unknown notice shows nothing.
- [ ] **Step 5:** Run `overview.test.ts`, `admin.test.ts`, `invites.test.ts` and `space-care.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(api): look after invited people on the admin page`

### Task 5: Setup and docs

**Files:**
- Modify: `packages/api/scripts/setup-lib.ts`, `docs/setup.md`, `docs/self-hosting.md`, `docs/assistant.md`, `docs/privacy-and-security.md`, `docs/known-limits.md`
- Test: `packages/api/test/setup.test.ts`

- [ ] **Step 1: Write the failing setup tests.** With Google set up, the output contains `See your prototypes at https://tack.example.com/admin`. With Google skipped, it contains `Your admin page is https://tack.ana.workers.dev/admin. It needs Google sign-in, so run "bun run setup" again to add it.`
- [ ] **Step 2:** Run it, see it FAIL. Make `setUpGoogle` return whether sign-in is set up, pass that to `closing`, and see it PASS.
- [ ] **Step 3: Update the docs:**
  - `setup.md`: "Allow the addresses" gains the saved address, what it is for and that it keeps its path. "Share the review link" uses `reviewLink`, with `reviewParam` for projects without an address.
  - `self-hosting.md`: a section "Your admin page" with how to open it, who can, and what to do without Google sign-in. In "Tokens", the bearer token is for `/mcp` and the `/admin/...` routes, not for the page.
  - `assistant.md`: the new fields of the project tools, and that invites can also be managed at `/admin`.
  - `privacy-and-security.md`: what the host sees on the page, that it has no comment text or review links of invited people, the 7-day sign-in, and that a project stores its address.
  - `known-limits.md`: replace "There is no page for it" and add that an address is changed through the assistant.
- [ ] **Step 4:** Run `bun run build`, which fails on a broken docs link, then `cd packages/widget && bunx vitest run test/docs.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `docs: explain the admin page and the saved address`

### Task 6: Prove it in a browser

**Files:**
- Create: `packages/widget/e2e/admin.spec.ts`
- Modify: `packages/api/scripts/seed-local.ts`, `packages/widget/playwright.config.ts` (add `admin` to the webkit list)

- [ ] **Step 1: Seed one more project** in `seed-local.ts`, next to the 2,000: name `Admin sample`, key `pk_e2e_admin`, allowed address `https://proto.example`, saved address `https://proto.example/checkout/`, with the shared e2e review code.
- [ ] **Step 2: Write the browser tests.** They sign in through the fake Google as `OWNER`:
  - signing in shows `Your prototypes`, and signing out brings back `Sign in with Google`
  - with `https://proto.example/**` answered by the test, `Open` on `Admin sample` opens a tab at `https://proto.example/checkout/?review=e2e-review-code1`
  - `Copy link` shows `Copied` (chromium also checks the clipboard)
  - making an invite shows a link that opens the invite page, and `Cancel link` stops it
  - signing in as `reviewer()` shows `That Google account does not run this Tack`
  - at 390 px wide, after renaming a row's text to 80 letters without spaces, `document.documentElement.scrollWidth` is 390
- [ ] **Step 3:** Run `e2e/admin.spec.ts` in chromium, firefox and webkit. Expected: PASS.
- [ ] **Step 4: Screenshots.** Run the Worker against a new local database in the session scratchpad with the mockup's sample data. Take layout A's three samples at 1280 and 390 px, in light and dark. Compare them with the mockup, fix obvious flaws, and **show Afnizar before polishing**.
- [ ] **Step 5: Security review.** Give a fresh `security-reviewer` agent the branch diff and the spec, with sign-in, the cookie, cross-site presses, the link rules and leaks from invited spaces as its focus. Fix what is real, with a test for each.
- [ ] **Step 6: Full suite, once:** `bun run typecheck && bun run lint && bun run test && bun run test:e2e`. Expected: all pass.
- [ ] **Step 7: Commit** `test: cover the admin page in a browser`
- [ ] **Step 8: Stop and report.** Opening a PR, merging, updating the live database and deploying each wait for Afnizar's OK. The database is updated before the deploy.
