# Stet Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy the Stet backend: the API the comment widget will call, the data store, and the MCP server an agent uses to read and resolve feedback.

**Architecture:** One Cloudflare Worker runs a Hono app. Public `/v1/*` routes serve the widget and are gated by project key, review code and origin. `/mcp` serves a stateless MCP server gated by a bearer token. Both call the same service functions over D1 through Drizzle. Shared types and pure helpers live in a `shared` package that the widget (plan 2) will also import.

**Tech Stack:** bun 1.4.4 workspaces, TypeScript, Hono, Drizzle ORM (SQLite/D1), Zod, `@modelcontextprotocol/sdk`, `agents` (`createMcpHandler` from `agents/mcp`), Vitest with `@cloudflare/vitest-plugin`, Wrangler 4.36 or later.

**Spec:** `docs/superpowers/specs/2026-12-21-stet-design.md`

This is plan 1 of 2. Plan 2 (the widget) is written after this one ships, against the real API.

## Global Constraints

- Repo root is `~/Development/stet`. It is its own git repo, private, never inside the Umia repo.
- No file storage. No R2 binding, no images, no screenshots anywhere.
- Every `/v1/*` read and write needs both the project key and the review code. The key alone returns nothing.
- Nothing is hard-deleted. Threads and comments get `deletedAt`.
- One workspace row with id `default`. Every project and token points to it.
- `authors.userId` exists and stays null. It is the slot for sign-in later.
- Any valid token can manage every project.
- Limits: comment body 1 to 5000 characters, author name 1 to 60 characters, element text 500 characters, element markup 4096 characters. Text and markup over the cap are cut by the server, body and name over the cap are rejected.
- Size labels by viewport width: `phone` below 640, `tablet` 640 to 1023, `desktop` 1024 and above.
- Kinds: `copy`, `layout`, `visual`, `motion`, `question`, `keep`, or null. A `keep` thread cannot be resolved.
- Rate limit for writes: 30 per 60 seconds per device id plus IP.
- Deploying to Cloudflare and creating the GitHub repo are outward actions. Ask the user before each.
- Code comments follow the user's rule: default to none.

## Review Focus

- A write with no `Origin` header (curl, a script) must be refused with 403, even with a valid key and review code. Test in Task 3.
- After the review code is replaced, the old code must stop working at once on reads and writes. Test in Task 8.
- A thread id from project A requested with project B's valid key and code must return 404, never the thread. Test in Task 4.
- An oversized element record must be cut to the caps and saved, and an oversized body must be rejected with 400. Test in Task 4.
- A revoked token must get 401 on `/mcp`. Test in Task 7.

## File Structure

```
package.json                      bun workspace root
biome.json
packages/shared/src/types.ts      Zod schemas and inferred types shared with the widget
packages/shared/src/page-path.ts  pagePath(url)
packages/shared/src/size.ts       sizeLabel(width)
packages/shared/src/origins.ts    originAllowed(origin, patterns)
packages/shared/src/index.ts      re-exports
packages/api/wrangler.jsonc
packages/api/vitest.config.ts
packages/api/drizzle.config.ts
packages/api/migrations/          generated SQL
packages/api/src/index.ts         Hono app, route mounting, /mcp hand-off
packages/api/src/env.ts           Env type
packages/api/src/db/schema.ts     Drizzle tables
packages/api/src/db/client.ts     db(env)
packages/api/src/lib/ids.ts       newId(), newKey(), newReviewCode(), newToken(), sha256Hex()
packages/api/src/middleware/gate.ts     project key, review code, origin, rate limit
packages/api/src/middleware/token.ts    bearer token
packages/api/src/services/projects.ts
packages/api/src/services/authors.ts
packages/api/src/services/threads.ts
packages/api/src/services/comments.ts
packages/api/src/services/tokens.ts
packages/api/src/routes/public.ts       /v1/*
packages/api/src/mcp.ts                 createServer(ctx)
packages/api/scripts/token.ts           create and revoke tokens
packages/api/test/helpers.ts            seedProject(), call()
packages/api/test/*.test.ts
```

---

### Task 1: Workspace and shared helpers

**Files:**
- Create: `package.json`, `biome.json`, `.gitignore`, `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/{types,page-path,size,origins,index}.ts`
- Test: `packages/shared/test/{page-path,size,origins}.test.ts`

**Interfaces:**
- Produces, all exported from `@stet/shared`:
  - `pagePath(url: string): string`
  - `sizeLabel(width: number): 'phone' | 'tablet' | 'desktop'`
  - `originAllowed(origin: string, patterns: string[]): boolean`
  - Zod schemas and types: `Kind`, `Theme` (`'light' | 'dark'`), `Anchor`, `ElementRecord`, `Change`, `NewThreadInput`, `Thread`, `Comment`, `ThreadEvent`, `ThreadDetail`

```ts
type Anchor = { selector: string; stableId?: string; text: string; index?: number; offsetX: number; offsetY: number } // offsets 0..100
type ElementRecord = { text: string; values: Record<string, { value: string; token?: string }>; markup: string }
type Change = { property: string; before: string; after: string } // property 'text' for wording
type NewThreadInput = {
  pageUrl: string; anchor: Anchor; element: ElementRecord
  viewport: { width: number; height: number }; theme: Theme
  userAgent: string; deployVersion?: string; kind?: Kind
  body: string; authorName: string
}
type Thread = {
  id: string; pagePath: string; pageUrl: string; anchor: Anchor; element: ElementRecord
  viewport: { width: number; height: number }; size: 'phone' | 'tablet' | 'desktop'; theme: Theme
  deployVersion: string | null; kind: Kind | null; status: 'open' | 'resolved'
  createdBy: { id: string; name: string }; createdAt: number
  resolvedBy: { id: string; name: string } | null; resolvedAt: number | null
  resolvedVersion: string | null; resolvedChanges: Change[] | null
  commentCount: number; lastActivityAt: number
}
type Comment = { id: string; threadId: string; author: { id: string; name: string }; body: string; createdAt: number; editedAt: number | null; mine: boolean }
type ThreadEvent = { id: string; type: 'created' | 'replied' | 'resolved' | 'reopened' | 'edited' | 'deleted'; actor: { id: string; name: string }; createdAt: number }
type ThreadDetail = Thread & { comments: Comment[]; events: ThreadEvent[] }
```

- [ ] **Step 1: Scaffold the workspace.** Root `package.json` with `"workspaces": ["packages/*"]`, `"packageManager": "bun@1.4.4"`, scripts `test` and `lint`. Run `git init` in `~/Development/stet`. `.gitignore` covers `node_modules`, `.wrangler`, `.dev.vars`, `dist`.

- [ ] **Step 2: Write the failing tests**

```ts
// page-path.test.ts
expect(pagePath('https://a.vercel.app/profile/')).toBe('/profile')
expect(pagePath('https://a.vercel.app/')).toBe('/')
expect(pagePath('https://a.vercel.app/p?option=b')).toBe('/p')
expect(pagePath('https://a.vercel.app/#/settings')).toBe('/#/settings')
expect(pagePath('https://a.vercel.app/p#section')).toBe('/p')

// size.test.ts
expect(sizeLabel(639)).toBe('phone')
expect(sizeLabel(640)).toBe('tablet')
expect(sizeLabel(1023)).toBe('tablet')
expect(sizeLabel(1024)).toBe('desktop')

// origins.test.ts
expect(originAllowed('http://localhost:3000', [])).toBe(true)
expect(originAllowed('http://127.0.0.1:5173', [])).toBe(true)
expect(originAllowed('https://proto.pages.dev', ['https://proto.pages.dev'])).toBe(true)
expect(originAllowed('https://proto-git-x-team.vercel.app', ['https://proto-*.vercel.app'])).toBe(true)
expect(originAllowed('https://evil.com', ['https://proto-*.vercel.app'])).toBe(false)
expect(originAllowed('https://proto-a.evil.vercel.app', ['https://proto-*.vercel.app'])).toBe(false)
expect(originAllowed('https://proto.pages.dev.evil.com', ['https://proto.pages.dev'])).toBe(false)
```

- [ ] **Step 3: Run them.** `bun test packages/shared`. Expected: FAIL, modules not found.

- [ ] **Step 4: Implement the three helpers and the schemas.** In `originAllowed`, `*` matches one or more of `[a-z0-9-]` and never a dot. Localhost and `127.0.0.1` on any port are always allowed. Zod schemas enforce the limits in Global Constraints for body and name; text and markup are not limited in the schema because the server cuts them.

- [ ] **Step 5: Run them.** `bun test packages/shared`. Expected: PASS.

- [ ] **Step 6: Commit.** `git add -A && git commit -m "chore: workspace and shared helpers"`

---

### Task 2: Worker, database and test harness

**Files:**
- Create: `packages/api/{package.json,tsconfig.json,wrangler.jsonc,vitest.config.ts,drizzle.config.ts}`, `packages/api/src/{index.ts,env.ts}`, `packages/api/src/db/{schema.ts,client.ts}`, `packages/api/src/lib/ids.ts`, `packages/api/test/{apply-migrations.ts,helpers.ts,health.test.ts}`
- Generated: `packages/api/migrations/0000_*.sql`

**Interfaces:**
- Produces:
  - `type Env = { DB: D1Database; WRITE_LIMITER: RateLimit }`
  - `db(env: Env)` returning a Drizzle client
  - `newId(): string` (UUID), `newKey(): string` (`pk_` + 24 url-safe chars), `newReviewCode(): string` (16 url-safe chars), `newToken(): string` (`stet_` + 43 url-safe chars), `sha256Hex(s: string): Promise<string>`
  - Tables exported from `db/schema.ts`: `workspaces`, `projects`, `tokens`, `authors`, `threads`, `comments`, `events`
  - Test helpers: `seedProject(overrides?): Promise<{ id: string; key: string; reviewCode: string }>` and `call(path, init?): Promise<Response>` which sends through the Worker

Columns (timestamps are integer milliseconds, JSON columns are text):
- `workspaces`: `id` pk, `name`, `createdAt`
- `projects`: `id` pk, `workspaceId`, `name`, `key` unique, `reviewCode`, `allowedOrigins` json string array, `createdAt`
- `tokens`: `id` pk, `workspaceId`, `ownerName`, `hash` unique, `createdAt`, `revokedAt` null
- `authors`: `id` pk, `projectId`, `name`, `deviceId` null, `tokenId` null, `userId` null, `createdAt`; unique on (`projectId`, `deviceId`) and on (`projectId`, `tokenId`)
- `threads`: `id` pk, `projectId`, `pagePath`, `pageUrl`, `anchor` json, `element` json, `viewportWidth`, `viewportHeight`, `theme`, `userAgent`, `deployVersion` null, `kind` null, `status`, `createdBy`, `createdAt`, `lastActivityAt`, `resolvedBy` null, `resolvedAt` null, `resolvedVersion` null, `resolvedChanges` json null, `deletedAt` null; index on (`projectId`, `status`, `pagePath`)
- `comments`: `id` pk, `threadId`, `authorId`, `body`, `createdAt`, `editedAt` null, `deletedAt` null; index on `threadId`
- `events`: `id` pk, `threadId`, `actorId`, `type`, `meta` json null, `createdAt`; index on `threadId`

- [ ] **Step 1: Configure.** `wrangler.jsonc` with `name: "stet"`, `main: "src/index.ts"`, a `d1_databases` entry bound as `DB` with `migrations_dir: "migrations"`, and a `ratelimits` entry named `WRITE_LIMITER` with `namespace_id: "1001"` and `simple: { limit: 30, period: 60 }`. `vitest.config.ts` uses `cloudflareTest` and `readD1Migrations` from `@cloudflare/vitest-plugin`, passes the migrations as the `TEST_MIGRATIONS` binding, and sets `setupFiles: ['./test/apply-migrations.ts']`, which calls `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)`.

- [ ] **Step 2: Write the failing test**

```ts
// health.test.ts
const res = await call('/health')
expect(res.status).toBe(200)
expect(await res.json()).toEqual({ ok: true })
const row = await env.DB.prepare("select id from workspaces where id = 'default'").first()
expect(row).toEqual({ id: 'default' })
```

- [ ] **Step 3: Run it.** `bun run --cwd packages/api test`. Expected: FAIL.

- [ ] **Step 4: Implement.** Write `db/schema.ts`, generate the migration with `bunx drizzle-kit generate`, and append an `insert or ignore` for the `default` workspace to the generated SQL. `src/index.ts` exports a Hono app with `GET /health`.

- [ ] **Step 5: Run it.** Expected: PASS.

- [ ] **Step 6: Commit.** `git commit -m "feat(api): worker, schema and test harness"`

---

### Task 3: The gate

**Files:**
- Create: `packages/api/src/middleware/gate.ts`, `packages/api/src/services/projects.ts`, `packages/api/src/routes/public.ts`
- Modify: `packages/api/src/index.ts`
- Test: `packages/api/test/gate.test.ts`

**Interfaces:**
- Request headers on every `/v1/*` call: `X-Stet-Key`, `X-Stet-Review`, `X-Stet-Device` (a UUID the browser made).
- Produces:
  - `gate` middleware. On success sets `c.var.project` (the project row) and `c.var.deviceId`.
  - `getProjectByKey(env, key): Promise<ProjectRow | null>`
  - `GET /v1/boot` returns `{ project: { id, name } }`
- Error bodies are `{ error: string }` with these codes: `unknown_project` 404, `review_code_required` 401, `origin_not_allowed` 403, `device_required` 400, `rate_limited` 429.

- [ ] **Step 1: Write the failing tests**

```ts
const p = await seedProject({ allowedOrigins: ['https://proto.pages.dev'] })
const h = { 'X-Stet-Key': p.key, 'X-Stet-Review': p.reviewCode, 'X-Stet-Device': crypto.randomUUID(), Origin: 'https://proto.pages.dev' }

expect((await call('/v1/boot', { headers: h })).status).toBe(200)
expect((await call('/v1/boot', { headers: { ...h, 'X-Stet-Key': 'pk_nope' } })).status).toBe(404)
expect((await call('/v1/boot', { headers: { ...h, 'X-Stet-Review': '' } })).status).toBe(401)
expect((await call('/v1/boot', { headers: { ...h, 'X-Stet-Review': 'wrong' } })).status).toBe(401)

// reads don't check origin, writes do
expect((await call('/v1/boot', { headers: { ...h, Origin: 'https://evil.com' } })).status).toBe(200)
expect((await call('/v1/threads', { method: 'POST', headers: { ...h, Origin: 'https://evil.com' }, body: '{}' })).status).toBe(403)
const { Origin, ...noOrigin } = h
expect((await call('/v1/threads', { method: 'POST', headers: noOrigin, body: '{}' })).status).toBe(403)

// preflight
const pre = await call('/v1/threads', { method: 'OPTIONS', headers: { Origin: 'https://proto.pages.dev', 'Access-Control-Request-Method': 'POST' } })
expect(pre.headers.get('Access-Control-Allow-Headers')).toContain('X-Stet-Review')
```

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement.** CORS reflects the request origin and allows the three `X-Stet-*` headers and `Content-Type`. The gate compares the review code in constant time. Origin and the rate limit (`env.WRITE_LIMITER.limit({ key: deviceId + ip })`) apply to non-GET methods only. A stub `POST /v1/threads` returning 400 is enough for these tests.

- [ ] **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(api): project gate"`

---

### Task 4: Create, list and read threads

**Files:**
- Create: `packages/api/src/services/{authors,threads}.ts`
- Modify: `packages/api/src/routes/public.ts`
- Test: `packages/api/test/threads.test.ts`

**Interfaces:**
- Consumes: `gate`, `pagePath`, `sizeLabel`, `NewThreadInput`.
- Produces:
  - `type Actor = { kind: 'device'; deviceId: string; name: string } | { kind: 'token'; tokenId: string; ownerName: string }`
  - `ensureAuthor(env, projectId, actor: Actor): Promise<{ id: string; name: string }>`. A device actor is found or created by (`projectId`, `deviceId`) and its name is updated if it changed. A token actor is named `Claude, for <ownerName>`.
  - `createThread(env, project, actor, input: NewThreadInput): Promise<ThreadDetail>`
  - `listThreads(env, projectId, filter: { status?: 'open' | 'resolved' | 'all'; pagePath?: string; kind?: Kind }): Promise<Thread[]>`, newest `lastActivityAt` first, default status `open`
  - `getThread(env, projectId, threadId, viewer?: { authorId: string }): Promise<ThreadDetail | null>`
  - Routes: `POST /v1/threads` 201, `GET /v1/threads?status=&path=&kind=`, `GET /v1/threads/:id`
  - `GET /v1/boot` now also returns `author: { id, name } | null` for the calling device, so the widget can tell which threads are its own by comparing with `createdBy.id`.

- [ ] **Step 1: Write the failing tests**

```ts
const created = await post('/v1/threads', validInput({ pageUrl: 'https://proto.pages.dev/profile/?option=b', viewport: { width: 390, height: 844 }, kind: 'copy', body: 'Too long', authorName: 'Rodrigo' }))
expect(created.status).toBe(201)
const t = await created.json()
expect(t.pagePath).toBe('/profile')
expect(t.pageUrl).toBe('https://proto.pages.dev/profile/?option=b')
expect(t.size).toBe('phone')
expect(t.status).toBe('open')
expect(t.comments).toHaveLength(1)
expect(t.comments[0]).toMatchObject({ body: 'Too long', mine: true, author: { name: 'Rodrigo' } })
expect(t.events.map(e => e.type)).toEqual(['created'])

expect((await getJson('/v1/boot')).author).toMatchObject({ id: t.createdBy.id, name: 'Rodrigo' })
expect((await getJson('/v1/boot', otherDevice)).author).toBeNull()

// same device, new name: one author, renamed
await post('/v1/threads', validInput({ authorName: 'Rodrigo N' }))
expect(await countAuthors(project.id)).toBe(1)

// list: all pages, open by default, filters work
expect((await getJson('/v1/threads')).threads).toHaveLength(2)
expect((await getJson('/v1/threads?path=/profile')).threads).toHaveLength(1)
expect((await getJson('/v1/threads?kind=copy')).threads).toHaveLength(1)
expect((await getJson('/v1/threads?status=resolved')).threads).toHaveLength(0)

// another device sees mine: false
expect((await getJson(`/v1/threads/${t.id}`, otherDevice)).comments[0].mine).toBe(false)

// caps
const big = await post('/v1/threads', validInput({ element: { text: 'x'.repeat(900), values: {}, markup: '<div>' + 'y'.repeat(9000) } }))
const bigT = await big.json()
expect(bigT.element.text).toHaveLength(500)
expect(bigT.element.markup).toHaveLength(4096)
expect((await post('/v1/threads', validInput({ body: 'z'.repeat(5001) }))).status).toBe(400)
expect((await post('/v1/threads', validInput({ authorName: '' }))).status).toBe(400)
expect((await post('/v1/threads', validInput({ body: 'Rapi 👍', authorName: 'Nico é' }))).status).toBe(201)

// cross-project
const other = await seedProject()
expect((await call(`/v1/threads/${t.id}`, { headers: headersFor(other) })).status).toBe(404)
```

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement the services and routes.** `createThread` writes the thread, its first comment and a `created` event in one `db.batch`. Invalid input returns 400 `{ error: 'invalid_input', issues }`.

- [ ] **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(api): create, list and read threads"`

---

### Task 5: Replies, edits and deletes

**Files:**
- Create: `packages/api/src/services/comments.ts`
- Modify: `packages/api/src/routes/public.ts`, `packages/api/src/services/threads.ts`
- Test: `packages/api/test/comments.test.ts`

**Interfaces:**
- Consumes: `ensureAuthor`, `getThread`, `Actor`.
- Produces:
  - `addComment(env, project, actor, threadId, body): Promise<Comment>`
  - `editComment(env, project, actor, commentId, body): Promise<Comment>`
  - `deleteComment(env, project, actor, commentId): Promise<void>`. A device actor may delete only its own. A token actor may delete any.
  - `deleteThread(env, project, actor, threadId): Promise<void>`, allowed for the thread's creator or a token actor
  - Routes: `POST /v1/threads/:id/comments` 201, `PATCH /v1/comments/:id`, `DELETE /v1/comments/:id` 204, `DELETE /v1/threads/:id` 204
  - Error codes: `not_found` 404, `not_yours` 403

- [ ] **Step 1: Write the failing tests**

```ts
const reply = await post(`/v1/threads/${t.id}/comments`, { body: 'Agree', authorName: 'Nico' }, deviceB)
expect(reply.status).toBe(201)
let d = await getJson(`/v1/threads/${t.id}`)
expect(d.commentCount).toBe(2)
expect(d.events.map(e => e.type)).toEqual(['created', 'replied'])
expect(d.lastActivityAt).toBeGreaterThanOrEqual(d.createdAt)

const c = (await reply.json()).id
expect((await patch(`/v1/comments/${c}`, { body: 'Agreed' }, deviceA)).status).toBe(403)
const edited = await (await patch(`/v1/comments/${c}`, { body: 'Agreed' }, deviceB)).json()
expect(edited.body).toBe('Agreed')
expect(edited.editedAt).not.toBeNull()

expect((await del(`/v1/comments/${c}`, deviceA)).status).toBe(403)
expect((await del(`/v1/comments/${c}`, deviceB)).status).toBe(204)
d = await getJson(`/v1/threads/${t.id}`)
expect(d.comments).toHaveLength(1)
expect(d.events.map(e => e.type)).toEqual(['created', 'replied', 'edited', 'deleted'])
expect(await rawCommentRow(c)).toMatchObject({ body: 'Agreed' }) // still stored, with deletedAt set

expect((await del(`/v1/threads/${t.id}`, deviceB)).status).toBe(403)
expect((await del(`/v1/threads/${t.id}`, deviceA)).status).toBe(204)
expect((await call(`/v1/threads/${t.id}`, { headers: hA })).status).toBe(404)
expect((await getJson('/v1/threads?status=all')).threads).toHaveLength(0)
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Each write also inserts its event and bumps `lastActivityAt` in the same batch.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(api): replies, edits and deletes"`

---

### Task 6: Resolve, reopen and saved changes

**Files:**
- Modify: `packages/api/src/services/threads.ts`, `packages/api/src/routes/public.ts`
- Test: `packages/api/test/resolve.test.ts`

**Interfaces:**
- Produces:
  - `resolveThread(env, project, actor, threadId, opts: { changes?: Change[]; deployVersion?: string }): Promise<ThreadDetail>`
  - `reopenThread(env, project, actor, threadId): Promise<ThreadDetail>`. Clears `resolvedBy`, `resolvedAt`, `resolvedVersion` and `resolvedChanges`.
  - `saveResolvedChanges(env, project, threadId, changes: Change[]): Promise<ThreadDetail>`. Writes only when the thread is resolved and `resolvedChanges` is null.
  - Routes: `POST /v1/threads/:id/resolve`, `POST /v1/threads/:id/reopen`, `PUT /v1/threads/:id/resolved-changes`
  - Error codes: `keep_cannot_resolve` 409, `already_resolved` 409, `not_resolved` 409, `changes_already_saved` 409

- [ ] **Step 1: Write the failing tests**

```ts
const changes = [{ property: 'padding', before: '12px', after: '16px' }]
const r = await (await post(`/v1/threads/${t.id}/resolve`, { changes, deployVersion: 'v2' }, deviceB)).json()
expect(r).toMatchObject({ status: 'resolved', resolvedVersion: 'v2', resolvedChanges: changes, resolvedBy: { name: 'Nico' } })
expect((await getJson('/v1/threads')).threads).toHaveLength(0)
expect((await getJson('/v1/threads?status=resolved')).threads).toHaveLength(1)
expect((await post(`/v1/threads/${t.id}/resolve`, {}, deviceB)).status).toBe(409)

const o = await (await post(`/v1/threads/${t.id}/reopen`, {}, deviceA)).json()
expect(o).toMatchObject({ status: 'open', resolvedBy: null, resolvedChanges: null })
expect(o.events.map(e => e.type)).toEqual(['created', 'resolved', 'reopened'])
expect((await post(`/v1/threads/${t.id}/reopen`, {}, deviceA)).status).toBe(409)

// resolved with no changes, saved later, once
await post(`/v1/threads/${t.id}/resolve`, {}, deviceB)
expect((await put(`/v1/threads/${t.id}/resolved-changes`, { changes })).status).toBe(200)
expect((await put(`/v1/threads/${t.id}/resolved-changes`, { changes: [] })).status).toBe(409)

const keep = await (await post('/v1/threads', validInput({ kind: 'keep' }))).json()
expect((await post(`/v1/threads/${keep.id}/resolve`, {})).status).toBe(409)
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(api): resolve, reopen and saved changes"`

---

### Task 7: Tokens and the admin script

**Files:**
- Create: `packages/api/src/services/tokens.ts`, `packages/api/src/middleware/token.ts`, `packages/api/scripts/token.ts`
- Modify: `packages/api/src/index.ts`, `packages/api/package.json`
- Test: `packages/api/test/token.test.ts`

**Interfaces:**
- Produces:
  - `createToken(env, ownerName): Promise<{ id: string; token: string }>`. Stores only `sha256Hex(token)`.
  - `revokeToken(env, id): Promise<void>`
  - `verifyToken(env, bearer: string): Promise<{ tokenId: string; ownerName: string } | null>`, null when unknown or revoked
  - `requireToken` middleware. Reads `Authorization: Bearer <token>`, sets `c.var.token`, otherwise 401 `{ error: 'invalid_token' }`.
  - `GET /admin/whoami` behind `requireToken`, returns `{ ownerName }`
  - Script: `bun run token create "<owner name>" [--remote]` prints the token once. `bun run token revoke <id> [--remote]`. `bun run token list [--remote]` prints id, owner and state, never the hash. The script generates the token locally and writes the row with `wrangler d1 execute stet --command`, local by default.

- [ ] **Step 1: Write the failing tests**

```ts
const { id, token } = await createToken(env, 'Afnizar')
expect(token).toMatch(/^stet_[A-Za-z0-9_-]{43}$/)
expect(await rawTokenRow(id)).not.toMatchObject({ hash: token })
expect((await call('/admin/whoami', { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200)
expect((await call('/admin/whoami')).status).toBe(401)
expect((await call('/admin/whoami', { headers: { Authorization: 'Bearer stet_wrong' } })).status).toBe(401)
await revokeToken(env, id)
expect((await call('/admin/whoami', { headers: { Authorization: `Bearer ${token}` } })).status).toBe(401)
expect((await call('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' })).status).toBe(401)
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Mount `requireToken` on `/admin/*` and `/mcp`. `/mcp` can return 501 after the token check until Task 8.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Try the script locally.** `bun run --cwd packages/api token create "Test"` then `token list`. Expected: one active row, and the token printed once.
- [ ] **Step 6: Commit.** `git commit -m "feat(api): tokens and admin script"`

---

### Task 8: Project management and the MCP server

**Files:**
- Create: `packages/api/src/mcp.ts`
- Modify: `packages/api/src/services/projects.ts`, `packages/api/src/index.ts`
- Test: `packages/api/test/{projects,mcp}.test.ts`

**Interfaces:**
- Consumes: every service from Tasks 4 to 7, with `Actor` of kind `token`.
- Produces:
  - `createProject(env, input: { name: string; allowedOrigins?: string[] }): Promise<ProjectRow>`
  - `updateProject(env, id, patch: { name?: string; allowedOrigins?: string[]; rotateKey?: boolean; rotateReviewCode?: boolean }): Promise<ProjectRow>`
  - `listProjects(env): Promise<ProjectRow[]>`
  - `projectSetup(project, baseUrl): { snippet: string; reviewParam: string }` where `snippet` is `<script src="{baseUrl}/loader.js" data-stet-key="{key}" defer></script>` and `reviewParam` is `?review={reviewCode}`
  - `createServer(ctx: { env: Env; token: { tokenId: string; ownerName: string }; baseUrl: string }): McpServer`
  - `/mcp` is handled by `createMcpHandler(createServer(ctx))(req, env, executionCtx)` with a new server per request.
- MCP tools. Each returns one text content item holding JSON.
  - `list_projects` with no input
  - `create_project` `{ name, allowedOrigins? }` returns the project plus `projectSetup`
  - `update_project` `{ projectId, name?, allowedOrigins?, rotateKey?, rotateReviewCode? }` returns the project plus `projectSetup`
  - `list_threads` `{ projectId?, url?, status?, pagePath?, kind? }`. Exactly one of `projectId` or `url` is required. With `url`, the project is found by matching the URL's origin against each project's allowed origins, and `pagePath` defaults to `pagePath(url)`. No match or more than one match returns a tool error that lists the candidates.
  - `get_thread` `{ projectId, threadId }` returns `ThreadDetail`
  - `reply` `{ projectId, threadId, body }`
  - `resolve` `{ projectId, threadId, note?, deployVersion? }`. A `note` is added as a reply first.
  - `reopen` `{ projectId, threadId }`
  - `delete_comment` `{ projectId, commentId }`

- [ ] **Step 1: Write the failing tests**

```ts
// projects.test.ts
const p = await createProject(env, { name: 'Profile', allowedOrigins: ['https://profile-*.vercel.app'] })
expect(p.key).toMatch(/^pk_/)
const old = { key: p.key, reviewCode: p.reviewCode }
const rotated = await updateProject(env, p.id, { rotateReviewCode: true })
expect(rotated.reviewCode).not.toBe(old.reviewCode)
expect(rotated.key).toBe(old.key)
expect((await call('/v1/boot', { headers: headersFor(old) })).status).toBe(401)
expect((await call('/v1/threads', { method: 'POST', headers: headersFor(old), body: JSON.stringify(validInput()) })).status).toBe(401)
expect((await call('/v1/boot', { headers: headersFor(rotated) })).status).toBe(200)
expect(projectSetup(rotated, 'https://stet.example.workers.dev').snippet)
  .toBe(`<script src="https://stet.example.workers.dev/loader.js" data-stet-key="${rotated.key}" defer></script>`)

// mcp.test.ts, using the SDK's Client over InMemoryTransport against createServer(ctx)
const tools = await client.listTools()
expect(tools.tools.map(t => t.name).sort()).toEqual(['create_project','delete_comment','get_thread','list_projects','list_threads','reopen','reply','resolve','update_project'])

const made = json(await client.callTool({ name: 'create_project', arguments: { name: 'Demo', allowedOrigins: ['https://demo.pages.dev'] } }))
const thread = await seedThread(made.id, { pageUrl: 'https://demo.pages.dev/pricing', kind: 'copy' })

const byUrl = json(await client.callTool({ name: 'list_threads', arguments: { url: 'https://demo.pages.dev/pricing' } }))
expect(byUrl.threads.map(t => t.id)).toEqual([thread.id])

const resolved = json(await client.callTool({ name: 'resolve', arguments: { projectId: made.id, threadId: thread.id, note: 'Shortened the heading' } }))
expect(resolved.status).toBe('resolved')
expect(resolved.resolvedBy.name).toBe('Claude, for Afnizar')
expect(resolved.comments.at(-1).body).toBe('Shortened the heading')
expect(resolved.resolvedChanges).toBeNull()

const none = await client.callTool({ name: 'list_threads', arguments: { url: 'https://unknown.example.com/' } })
expect(none.isError).toBe(true)
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the project services, then `createServer` with `server.registerTool` and Zod input shapes, then the `/mcp` hand-off.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(api): project management and MCP server"`

---

### Task 9: Deploy and check it end to end

**Files:**
- Modify: `packages/api/wrangler.jsonc` (the real `database_id`)
- Create: `README.md`

- [ ] **Step 1: Ask the user to confirm** creating the D1 database and deploying the Worker to their personal Cloudflare account.
- [ ] **Step 2: Create the database.** `bunx wrangler d1 create stet`, copy the id into `wrangler.jsonc`, then `bunx wrangler d1 migrations apply stet --remote`.
- [ ] **Step 3: Deploy.** `bunx wrangler deploy`. Note the `workers.dev` address it prints.
- [ ] **Step 4: Check health.** `curl https://<address>/health`. Expected: `{"ok":true}`.
- [ ] **Step 5: Make a token.** `bun run --cwd packages/api token create "Afnizar" --remote`. The token is shown once in the terminal. Do not paste it into chat or commit it.
- [ ] **Step 6: Connect the MCP in Claude Code.** The user runs `claude mcp add --transport http stet https://<address>/mcp --header "Authorization: Bearer <token>"` themselves so the token stays out of the transcript.
- [ ] **Step 7: Smoke test through the MCP.** Call `create_project`, then `list_threads` for it. Expected: a snippet and review parameter, then an empty list.
- [ ] **Step 8: Write the README.** What Stet is, how to run tests, how to deploy, how to make and revoke a token, how to add the MCP. No personal names.
- [ ] **Step 9: Commit.** `git commit -m "chore: deploy config and readme"`. Ask before creating the private GitHub repo and pushing.

---

## What this plan leaves for plan 2

- `/loader.js` and `/widget.js`, served by this Worker. The snippet already points at `/loader.js`.
- Everything a commenter sees: comment mode, pins, the sidebar, design values, kinds, the before and after comparison, sizes and themes, touch, the top layer.
- The widget computes `Change[]` and calls `PUT /v1/threads/:id/resolved-changes` for threads the agent resolved.
