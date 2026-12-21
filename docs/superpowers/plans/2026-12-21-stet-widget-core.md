# Stet Widget Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Stet widget so a teammate can open a review link on any prototype, pin a comment to an element, reply, resolve, and browse every thread in a sidebar.

**Architecture:** A tiny loader script (`/loader.js`) runs on every page load and does nothing unless a review code is present. With a code, it loads the full widget (`/widget.js`), which mounts one host element with a shadow root in the browser's top layer and talks to the live `/v1` API. Both files are built by Vite from `packages/widget` and served by the existing Worker as static assets. Pure logic (anchors, element records, storage, API client) is separate from the Preact UI so it can be unit tested without a browser.

**Tech Stack:** bun 1.5.0 workspace, TypeScript, Preact with `@preact/signals`, Vite (library mode, IIFE output), Vitest with happy-dom for units, Playwright for end-to-end, Wrangler static assets.

**Spec:** `docs/superpowers/specs/2026-12-21-stet-design.md`

This is plan 2. Plan 1 (backend) is live at `https://stet.afnizarnur.workers.dev`. The three designer features (design values and tokens on a comment, the kind picker with "keep this", and before and after) are set aside for now and are not planned. This plan sends `element.values` as `{}` and `kind` as null, and leaves `resolved-changes` uncalled.

## Global Constraints

- The widget never changes the prototype's own elements: no attributes, classes, styles or children added to anything it did not create. The one exception is Task 11's host placement inside an open native modal dialog, where the host is appended as the dialog's last child and removed when it closes.
- Everything the widget draws lives inside one host element `<stet-root>` with a closed-over shadow root. No styles leak in or out. No global CSS, no global variables except `window.__stet` (an object with `version` only).
- On a page with no review code, the loader makes no network request and adds nothing to the DOM.
- No images are captured or stored. No screenshots.
- Saved element records never include typed field values. `input`, `textarea` and `select` values and `value` attributes are stripped, `type=password` fields are removed entirely, and anything inside `[data-stet-ignore]` is replaced by an empty placeholder of the same tag.
- Limits the API enforces, which the widget must respect before sending: body 1 to 5000 characters, name 1 to 60, `anchor.selector` 2000, `anchor.stableId` 200, `anchor.text` 500, `element.text` cut to 500, `element.markup` cut to 4096, `userAgent` 512, `pageUrl` 2000, request body 64 KB.
- Request headers on every API call: `X-Stet-Key`, `X-Stet-Review`, `X-Stet-Device` (a lowercase UUID). The API base URL is the origin of the loader's own `src`.
- Storage keys, all in `localStorage`: `stet:device` (UUID), `stet:name`, `stet:review:<projectKey>`, `stet:seen:<projectKey>` (JSON map of thread id to last seen `lastActivityAt`).
- The look follows the "Look" section below. Not Umia DS. Numbers use the sans font with `tabular-nums`. Controls are black and white. Colour is used only for people's avatars and pins.
- Size labels by width: `phone` below 640, `tablet` 640 to 1023, `desktop` 1024 and above (`sizeLabel` from `@stet/shared`).
- `loader.js` stays under 2 KB minified. `widget.js` stays under 60 KB gzip.
- Code comments: default to none.
- Deploying the Worker and pushing to GitHub are outward actions. Ask the user before each.

## Look

Light, quiet surfaces with black for controls, so the widget reads as a tool layer on top of any prototype. The only colour is people: each person has their own colour on their avatar and their pins. Each detail below is borrowed from one reference; the structure is Stet's own.

**Tokens** (CSS custom properties on the shadow root's `:host`, with a dark set under `@media (prefers-color-scheme: dark)`):
- `--stet-surface` `#FFFFFF` (dark `#1C1C1C`), `--stet-surface-2` `#F5F5F5` (dark `#262626`)
- `--stet-ink` `#111111` (dark `#F5F5F5`), `--stet-ink-2` `#6B6B6B` (dark `#A3A3A3`)
- `--stet-line` `rgba(0,0,0,0.08)` (dark `rgba(255,255,255,0.12)`)
- `--stet-strong` `#111111` with `--stet-on-strong` `#FFFFFF` (dark: swapped)
- `--stet-shadow` `0 1px 2px rgba(0,0,0,0.06), 0 8px 24px rgba(0,0,0,0.12)`
- Radius: 8 px controls, 12 px cards, full for pills and pins
- Type: `-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif`; 13 px / 18 px body, 12 px / 16 px meta in `--stet-ink-2`, 13 px / 18 px weight 600 for names. `font-variant-numeric: tabular-nums` everywhere.
- Spacing steps: 4, 8, 12, 16 px
- Every surface has a 1 px `--stet-line` border as well as the shadow, so it holds its edge on both light and dark prototypes.

**People: an avatar and a colour each.**
- There are no accounts yet, so an avatar is the person's initials on their colour: the first letter of the first two words of their name, uppercase, white, weight 600.
- `personColor(id: string): string` picks one of eight colours from a stable hash of the author id (FNV-1a, modulo 8), so a person keeps the same colour on every device and visit: `#2563EB`, `#7C3AED`, `#DB2777`, `#DC2626`, `#C2410C`, `#B45309`, `#0369A1`, `#4F46E5`. The orange was darkened from `#EA580C` (3.6:1 with white) to `#C2410C` so that all eight pass 4.5:1 with white initials. There is no green.
- An agent (`isAgent`) is always `--stet-strong` with a small four-point spark in place of initials.
- `initials(name: string): string` and `personColor` live in `packages/widget/src/people.ts` with unit tests: same id gives the same colour; `"rodrigo n"` gives `RN`; `"Nico"` gives `N`; an emoji-only name gives its first character.
- Avatar sizes: 20 px in thread cards and list rows, 28 px as a pin.

**Launcher: a floating pill at the bottom centre** (from Framer's canvas toolbar).
- One pill, 40 px tall, `--stet-surface`, 16 px from the bottom edge, centred. Two icon buttons inside, 32 px each: "Comment" (speech bubble) and "Comments" (list) with the open count beside it as plain text.
- The active button gets a `--stet-strong` fill with `--stet-on-strong` icon.
- This replaces the bottom-right round button described in Tasks 6 and 9. Where those tasks say "40 px round button, bottom right", build this pill, and adjust the "hostile page" test to check the pill's 40 px height and that the bottom-centre point belongs to `<stet-root>`.

**Pins: a teardrop avatar in the author's colour** (from Figma and Sketch).
- 28 px circle filled with the thread author's colour, their initials in white at 12 px weight 600, a 2 px `--stet-surface` ring and the shadow. The bottom-left corner is square (`border-radius: 50% 50% 50% 0`), and that corner sits on the anchor point.
- A cluster shows its count in place of the initials, on `--stet-strong`.
- Resolved pins, when shown, are 40% opacity with a `--stet-surface` fill and `--stet-ink` text.
- On hover or focus a pin scales to 1.08 over 120 ms.

**Picker outline with a label** (from Claude's artifact comment mode).
- The hovered element gets a 1.5 px `--stet-strong` outline box with 4 px radius, drawn by the widget, not on the element.
- A small chip sits on the top-left of the outline: `--stet-strong` fill, 11 px text, showing the tag name and the first 24 characters of the element's text, for example `h1  Ideas for brands…`.

**Thread card and composer: one soft card** (from Framer and Sketch).
- 300 px wide card, 12 px radius, opening beside the pin. Header row: author name, time in meta style, then a "Resolve" check icon button and a "More" menu on the right.
- Each comment: a 20 px avatar, then name and time on one line, body below.
- **Reactions** (from Miro and Confluence): under a comment, each used emoji is a small chip, 24 px tall, `--stet-surface-2`, showing the emoji and its count. A chip you reacted with has a 1 px `--stet-strong` border. Hovering a chip shows the names. A faint "add reaction" button after the chips (and on hover of a comment with none) opens a single row of the eight emoji in a small popover. Clicking a chip toggles your own reaction.
- The reply field is a single line that grows, at the bottom of the card, with a round 28 px send button in `--stet-strong` that appears once there is text.
- The composer is the same card with only the field. "Cancel" is a text button, "Comment" a `--stet-strong` button.
- Cards open with opacity 0 to 1 and scale 0.98 to 1 over 120 ms, from the pin's corner. No motion under `prefers-reduced-motion`.

**Comments list: a floating card, not a full-height panel** (from Magnific and Sketch).
- A 340 px card anchored 16 px from the top-right corner, at most 70% of the viewport height, scrolling inside. It leaves the prototype visible around it. On viewports under 640 px it is a bottom sheet, full width, at most 70% of the height.
- Top: a search field, then a two-part segmented control "Open" and "Resolved" (this is the "Show resolved" switch from Task 9, in a clearer form), and an "Only mine" switch on the same row.
- Each row quotes the element it's about, the way Notion and Confluence quote the commented text: a 2 px `--stet-line` bar on the left with the element text in meta style, one line, truncated. Above it the author's 20 px avatar, name and time, below it the first line of the latest comment. Count and size label sit on the right in meta style. Unread is a 6 px `--stet-strong` dot before the author name.
- Group headings "Not on screen" and "Other pages" are 12 px meta text with a top divider.

**Icons.** Inline SVG, 20 px, 1.5 px stroke, drawn in the widget's own bundle. No icon font, no external requests.

References, for whoever restyles this later: Framer comments, Sketch comments, Jitter comments, Magnific comments, Miro reactions, Notion and Confluence comment panels, Claude artifact comment mode, all on Mobbin.

## Review Focus

- A prototype whose own CSS sets `* { all: unset }`, `button { display: none }` or a huge `z-index` on its header must not change how the widget looks or stacks. Test in Task 6.
- Typing `c` inside the prototype's own input, textarea or contenteditable must never toggle comment mode. Test in Task 6.
- A comment made on an element that is later removed must still be listed, under "Not on screen", with its saved text. Test in Task 9.
- A thread from another page of the same prototype must be listed with a link to its exact saved URL, and must not draw a pin on this page. Test in Task 9.
- When the API is unreachable or returns 401 (review code replaced), the widget must show one quiet message in its own UI and never throw into the page or retry in a tight loop. Test in Task 10.

## File Structure

```
packages/widget/package.json
packages/widget/vite.config.ts            two builds: loader and widget, IIFE
packages/widget/vitest.config.ts          happy-dom
packages/widget/playwright.config.ts      starts the API and a fixture server
packages/widget/public/_headers           cache rules for the two scripts
packages/widget/src/loader.ts             entry for loader.js
packages/widget/src/loader-lib.ts         pure parts of the loader
packages/widget/src/main.ts               entry for widget.js: boot and mount
packages/widget/src/config.ts             Config type, read from the script tag
packages/widget/src/storage.ts            localStorage wrappers
packages/widget/src/api.ts                typed client for /v1
packages/widget/src/anchor/build.ts       element -> Anchor
packages/widget/src/anchor/resolve.ts     Anchor -> element or null
packages/widget/src/anchor/selector.ts    CSS selector for an element
packages/widget/src/record.ts             element -> ElementRecord, with private content stripped
packages/widget/src/state.ts              signals: threads, mode, open thread, sidebar, errors
packages/widget/src/sync.ts               polling, focus refetch, route watching
packages/widget/src/host.ts               host element, shadow root, top layer, dialog placement
packages/widget/src/track.ts              keeps pin positions in step with the page
packages/widget/src/ui/App.tsx
packages/widget/src/ui/Launcher.tsx       floating button
packages/widget/src/ui/Picker.tsx         hover highlight and click capture in comment mode
packages/widget/src/ui/Composer.tsx
packages/widget/src/ui/Pins.tsx
packages/widget/src/ui/ThreadCard.tsx
packages/widget/src/ui/Sidebar.tsx
packages/widget/src/ui/styles.css         imported as a string into the shadow root
packages/widget/test/*.test.ts            unit tests
packages/widget/e2e/fixtures/*.html       fixture prototype pages
packages/widget/e2e/*.spec.ts
packages/api/scripts/seed-local.ts        inserts a known project into local D1 for e2e
packages/api/wrangler.jsonc               adds the assets directory
```

---

### Task 1: Package, build and the loader

**Files:**
- Create: `packages/widget/{package.json,tsconfig.json,vite.config.ts,vitest.config.ts}`, `packages/widget/public/_headers`, `packages/widget/src/{loader.ts,loader-lib.ts,config.ts,main.ts}`
- Modify: `packages/api/wrangler.jsonc`, root `package.json` scripts
- Test: `packages/widget/test/loader.test.ts`

**Interfaces:**
- Produces:
  - `type Config = { apiBase: string; projectKey: string; deployVersion: string | null; shortcut: boolean }`
  - `readConfig(script: HTMLScriptElement): Config | null`. `projectKey` from `data-stet-key` (null config when missing), `deployVersion` from `data-stet-version`, `shortcut` false only when `data-stet-shortcut="off"`, `apiBase` is `new URL(script.src).origin`.
  - `takeReviewCode(href: string): { code: string | null; cleanHref: string }`. Reads `review` from the query string and returns the URL without it, keeping every other parameter and the hash.
  - `shouldLoad(storedCode: string | null, urlCode: string | null): string | null`. Returns the code to use, the URL one winning.
  - Build outputs `dist/loader.js` and `dist/widget.js`.
- The snippet the backend already hands out is `<script src="{base}/loader.js" data-stet-key="{key}" defer></script>`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(takeReviewCode('https://p.dev/a?review=abc&tab=2#x')).toEqual({ code: 'abc', cleanHref: 'https://p.dev/a?tab=2#x' })
expect(takeReviewCode('https://p.dev/a?tab=2')).toEqual({ code: null, cleanHref: 'https://p.dev/a?tab=2' })
expect(takeReviewCode('https://p.dev/a?review=')).toEqual({ code: null, cleanHref: 'https://p.dev/a' })
expect(shouldLoad('old', 'new')).toBe('new')
expect(shouldLoad('old', null)).toBe('old')
expect(shouldLoad(null, null)).toBeNull()

const s = document.createElement('script')
s.src = 'https://stet.example.workers.dev/loader.js'
expect(readConfig(s)).toBeNull()
s.dataset.stetKey = 'pk_abc'
expect(readConfig(s)).toEqual({ apiBase: 'https://stet.example.workers.dev', projectKey: 'pk_abc', deployVersion: null, shortcut: true })
s.dataset.stetShortcut = 'off'
s.dataset.stetVersion = 'v12'
expect(readConfig(s)).toMatchObject({ deployVersion: 'v12', shortcut: false })
```

- [ ] **Step 2: Run them.** `bun run --cwd packages/widget test`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement.** `loader.ts` uses `document.currentScript`, calls `readConfig`, `takeReviewCode(location.href)` and `shouldLoad` with `localStorage['stet:review:<key>']`. With a URL code it saves it and calls `history.replaceState` with `cleanHref`. With a code to use, it appends one `<script src="{apiBase}/widget.js" defer>` carrying the same `data-` attributes plus `data-stet-review`. With none, it returns. All `localStorage` access is wrapped so a blocked storage never throws into the page. `main.ts` is a stub that sets `window.__stet = { version }`.

- [ ] **Step 4: Build and serve.** `vite.config.ts` builds both entries as IIFE into `dist/`. Add `"assets": { "directory": "../widget/dist" }` to `packages/api/wrangler.jsonc`. `public/_headers` gives `/loader.js` `Cache-Control: public, max-age=300` and `/widget.js` `Cache-Control: public, max-age=300`, both with `Access-Control-Allow-Origin: *`. Root scripts: `build` builds the widget, and the api `test` and deploy scripts depend on it.

- [ ] **Step 5: Verify.** Tests pass. `bun run build` writes both files, and `loader.js` is under 2 KB. `bunx wrangler dev` in `packages/api` serves `GET /loader.js` with 200 and `GET /health` still returns `{"ok":true}`. The existing 75 API tests still pass.

- [ ] **Step 6: Commit.** `git commit -m "feat(widget): package, build and loader"`

---

### Task 2: Reactions and an agent flag in the backend

**Files:**
- Modify: `packages/shared/src/types.ts`, `packages/api/src/db/schema.ts`, `packages/api/src/services/{threads,comments}.ts`, `packages/api/src/routes/public.ts`, `packages/api/src/mcp.ts`
- Create: `packages/shared/src/reactions.ts`, `packages/api/src/services/reactions.ts`, a new generated migration in `packages/api/migrations/`
- Test: `packages/api/test/reactions.test.ts`, plus updates to `mcp.test.ts`

**Interfaces:**
- Produces, in `@stet/shared`:
  - `REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🤔', '🔥'] as const` and `type ReactionEmoji`
  - `Person` becomes `{ id: string; name: string; isAgent: boolean }` everywhere it appears (`createdBy`, `resolvedBy`, comment `author`, event `actor`). `isAgent` is true when the author row has a `tokenId`.
  - `Comment` gains `reactions: { emoji: ReactionEmoji; count: number; mine: boolean; names: string[] }[]`, in `REACTIONS` order, only for emoji with at least one reaction. `names` holds at most 10 names.
- New table `reactions`: `id` pk, `commentId`, `authorId`, `emoji`, `createdAt`; unique on (`commentId`, `authorId`, `emoji`); index on `commentId`.
- Service: `setReaction(env, project, actor, commentId, emoji, on: boolean): Promise<Comment>`. Project-scoped like every other lookup, 404 `not_found` for a missing, deleted or other-project comment. Adding twice or removing a reaction that isn't there is a no-op. A device actor with no author row needs a name: the route takes an optional `authorName` and returns 400 `invalid_input` when the device has no author and no name is sent.
- Routes: `PUT /v1/comments/:id/reactions` with `{ emoji, authorName? }` and `DELETE /v1/comments/:id/reactions` with `{ emoji }`. Both return the `Comment`. An emoji outside `REACTIONS` returns 400 `invalid_input`.
- Reactions write no event and do not change `lastActivityAt`, so they never make a thread unread.
- Removing a reaction deletes its row. A deleted comment's reactions are simply not returned.
- MCP: `get_thread` returns reactions on each comment. New tool `react` `{ projectId, commentId, emoji, on?: boolean }` (default true), returning the comment. The tool list becomes 11.

- [ ] **Step 1: Write the failing tests**

```ts
const c = t.comments[0].id
let r = await (await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)).json()
expect(r.reactions).toEqual([{ emoji: '👍', count: 1, mine: true, names: ['Rodrigo'] }])
await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)                      // twice is a no-op
await put(`/v1/comments/${c}/reactions`, { emoji: '👍', authorName: 'Nico' }, deviceB)  // new device, name sent
await put(`/v1/comments/${c}/reactions`, { emoji: '🎉', authorName: 'Nico' }, deviceB)
const d = await getJson(`/v1/threads/${t.id}`, deviceB)
expect(d.comments[0].reactions).toEqual([
  { emoji: '👍', count: 2, mine: true, names: ['Rodrigo', 'Nico'] },
  { emoji: '🎉', count: 1, mine: true, names: ['Nico'] },
])
expect(d.lastActivityAt).toBe(t.lastActivityAt)
expect(d.events.map(e => e.type)).toEqual(['created'])

r = await (await del(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceA)).json()
expect(r.reactions.find(x => x.emoji === '👍')).toMatchObject({ count: 1, mine: false })

expect((await put(`/v1/comments/${c}/reactions`, { emoji: '🍕' }, deviceA)).status).toBe(400)
expect((await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, deviceWithNoAuthor)).status).toBe(400)
expect((await put(`/v1/comments/${c}/reactions`, { emoji: '👍' }, otherProjectDevice)).status).toBe(404)

expect(t.createdBy.isAgent).toBe(false)
// through the MCP
const reacted = json(await client.callTool({ name: 'react', arguments: { projectId, commentId: c, emoji: '👀' } }))
expect(reacted.reactions.find(x => x.emoji === '👀')).toMatchObject({ count: 1, names: ['Claude, for Afnizar'] })
const replied = json(await client.callTool({ name: 'reply', arguments: { projectId, threadId: t.id, body: 'On it' } }))
expect(replied.author.isAgent).toBe(true)
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Generate the migration with `bunx drizzle-kit generate`. Update existing tests whose expected `Person` objects now carry `isAgent`.
- [ ] **Step 4: Run the full api suite, the type check and Biome.** Expected: all clean.
- [ ] **Step 5: Commit.** `git commit -m "feat(api): reactions and agent flag"`. The new migration is applied to the live database in the final task, not here.

---

### Task 3: Storage and the API client

**Files:**
- Create: `packages/widget/src/{storage.ts,api.ts}`
- Test: `packages/widget/test/{storage,api}.test.ts`

**Interfaces:**
- Consumes: `Config`, types from `@stet/shared`.
- Produces:
  - `storage.deviceId(): string` (creates and saves a lowercase UUID once), `storage.name(): string | null`, `storage.setName(n)`, `storage.reviewCode(key)`, `storage.setReviewCode(key, code)`, `storage.clearReviewCode(key)`, `storage.seen(key): Record<string, number>`, `storage.markSeen(key, threadId, lastActivityAt)`. Every function falls back to an in-memory map when `localStorage` throws.
  - `class ApiError extends Error { status: number; code: string }`
  - `createApi(config: Config, reviewCode: string, deviceId: string)` returning:
    - `boot(): Promise<{ project: { id: string; name: string }; author: { id: string; name: string } | null }>`
    - `listThreads(status: 'open' | 'resolved' | 'all'): Promise<ThreadSummary[]>`
    - `getThread(id): Promise<ThreadDetail>`
    - `createThread(input: NewThreadInput): Promise<ThreadDetail>`
    - `reply(threadId, body, authorName): Promise<Comment>`
    - `editComment(id, body): Promise<Comment>`
    - `deleteComment(id): Promise<void>`
    - `deleteThread(id): Promise<void>`
    - `resolve(threadId, authorName?): Promise<ThreadDetail>`
    - `reopen(threadId, authorName?): Promise<ThreadDetail>`
    - `react(commentId, emoji: ReactionEmoji, on: boolean, authorName?): Promise<Comment>`
  - A non-2xx response throws `ApiError` with the body's `error` as `code` (or `network` when fetch itself fails, status 0).

- [ ] **Step 1: Write the failing tests** with a stubbed `fetch`:

```ts
const api = createApi({ apiBase: 'https://s.dev', projectKey: 'pk_1', deployVersion: null, shortcut: true }, 'rev', 'dev-uuid')
await api.listThreads('all')
expect(fetchMock).toHaveBeenCalledWith('https://s.dev/v1/threads?status=all&limit=500', expect.objectContaining({
  headers: expect.objectContaining({ 'X-Stet-Key': 'pk_1', 'X-Stet-Review': 'rev', 'X-Stet-Device': 'dev-uuid' }),
}))
fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'review_code_required' }), { status: 401 }))
await expect(api.boot()).rejects.toMatchObject({ status: 401, code: 'review_code_required' })
fetchMock.mockRejectedValueOnce(new TypeError('failed'))
await expect(api.boot()).rejects.toMatchObject({ status: 0, code: 'network' })

expect(storage.deviceId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/)
expect(storage.deviceId()).toBe(storage.deviceId())
storage.markSeen('pk_1', 't1', 50)
expect(storage.seen('pk_1')).toEqual({ t1: 50 })
```

Plus one test that every storage function still works when `localStorage.setItem` and `getItem` throw.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(widget): storage and API client"`

---

### Task 4: Anchors

**Files:**
- Create: `packages/widget/src/anchor/{selector.ts,build.ts,resolve.ts}`
- Test: `packages/widget/test/anchor.test.ts`

**Interfaces:**
- Produces:
  - `selectorFor(el: Element): string`. Prefers, in order: `#id` when the id is unique in the document and does not look generated; a `[data-testid]`, `[data-id]` or `[data-stet-id]` attribute on the element; otherwise a path of at most 6 steps from the nearest ancestor that has one of those, each step `tag:nth-of-type(n)`, falling back to a path from `body`. An id looks generated when it matches `/^(:r|radix-|headlessui-|react-aria)|\d{4,}/`.
  - `stableIdFor(el: Element): string | undefined`. The value of the first of `data-stet-id`, `data-testid`, `data-id`, or a non-generated `id`, on the element or its nearest ancestor within 3 levels.
  - `buildAnchor(el: Element, clientX: number, clientY: number): Anchor`. `text` is the element's `innerText` trimmed and collapsed, first 500 characters. `index` is its position among elements matching the same selector. Offsets are the click position as a percentage of the element's bounding box, clamped 0 to 100.
  - `resolveAnchor(anchor: Anchor, root: ParentNode): Element | null`. Query the selector. One match: return it. Several: prefer the one whose text equals `anchor.text`, then the one at `anchor.index`, then the first. None, or an invalid selector: when `stableId` is set, try each stable attribute for that value. Otherwise null. Elements inside `<stet-root>` never match.

- [ ] **Step 1: Write the failing tests**

```ts
document.body.innerHTML = `
  <main data-testid="page">
    <h1 id="title">Profile</h1>
    <ul><li class="card">Alpha</li><li class="card">Beta</li><li class="card">Gamma</li></ul>
    <button id=":r3:">Save</button>
  </main>`
const title = document.querySelector('h1')!
expect(selectorFor(title)).toBe('#title')
const beta = document.querySelectorAll('li')[1]
expect(document.querySelector(selectorFor(beta))).toBe(beta)
expect(selectorFor(document.querySelector('button')!)).not.toContain(':r3:')

const a = buildAnchor(beta, 0, 0)
expect(a.text).toBe('Beta')
expect(resolveAnchor(a, document)).toBe(beta)

// list reordered: text wins over position
const ul = document.querySelector('ul')!
ul.prepend(ul.lastElementChild!)
expect(resolveAnchor(a, document)?.textContent).toBe('Beta')

// text changed: falls back to index, still resolves
beta.textContent = 'Beta 2'
expect(resolveAnchor(a, document)).not.toBeNull()

// removed
ul.remove()
expect(resolveAnchor(a, document)).toBeNull()

// invalid selector never throws
expect(resolveAnchor({ ...a, selector: '::::' }, document)).toBeNull()
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Escape ids and attribute values with `CSS.escape`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(widget): anchors"`

---

### Task 5: Element records with private content removed

**Files:**
- Create: `packages/widget/src/record.ts`
- Test: `packages/widget/test/record.test.ts`

**Interfaces:**
- Produces: `buildRecord(el: Element): ElementRecord`. `text` is the trimmed, collapsed `innerText`, first 500 characters. `values` is `{}` in this plan. `markup` is the `outerHTML` of a sanitised clone, cut to 4096 characters.
- Sanitising the clone: remove `script`, `style`, `svg` contents (keep an empty `<svg>`), `iframe`, and comments; remove `value`, `checked`, `selected`, `srcdoc` and every `on*` attribute; remove `input[type=password]` elements; empty the text of `textarea` and of any `[contenteditable]`; replace each `[data-stet-ignore]` subtree with an empty element of the same tag; drop `src` and `href` values longer than 200 characters; collapse whitespace.
- The original element is never modified.

- [ ] **Step 1: Write the failing tests**

```ts
document.body.innerHTML = `
  <form id="f">
    <label>Email <input name="email" value="a@b.co"></label>
    <input type="password" value="hunter2">
    <textarea>secret note</textarea>
    <div data-stet-ignore><span>0xABCDEF wallet</span></div>
    <button onclick="x()">Send</button>
    <script>var t = 1</script>
  </form>`
const form = document.querySelector('#f')!
;(form.querySelector('[name=email]') as HTMLInputElement).value = 'typed@later.com'
const before = form.outerHTML
const r = buildRecord(form)
expect(r.markup).not.toContain('a@b.co')
expect(r.markup).not.toContain('typed@later.com')
expect(r.markup).not.toContain('hunter2')
expect(r.markup).not.toContain('type="password"')
expect(r.markup).not.toContain('secret note')
expect(r.markup).not.toContain('0xABCDEF')
expect(r.markup).not.toContain('onclick')
expect(r.markup).not.toContain('var t')
expect(r.text).not.toContain('0xABCDEF')
expect(r.values).toEqual({})
expect(form.outerHTML).toBe(before)

const big = document.createElement('div')
big.innerHTML = '<p>' + 'y'.repeat(9000) + '</p>'
expect(buildRecord(big).markup.length).toBe(4096)
expect(buildRecord(big).text.length).toBe(500)
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `text` must also skip `[data-stet-ignore]` subtrees and field values.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(widget): element records without private content"`

---

### Task 6: Host, launcher, comment mode and the end-to-end harness

**Files:**
- Create: `packages/widget/src/{host.ts,state.ts}`, `packages/widget/src/ui/{App.tsx,Launcher.tsx,Picker.tsx,styles.css}`, `packages/widget/playwright.config.ts`, `packages/widget/e2e/fixtures/{basic.html,hostile.html}`, `packages/widget/e2e/{helpers.ts,mode.spec.ts}`, `packages/api/scripts/seed-local.ts`
- Modify: `packages/widget/src/main.ts`

**Interfaces:**
- Consumes: `Config`, `createApi`, `storage`.
- Produces:
  - `mountHost(): { host: HTMLElement; root: ShadowRoot }`. Creates `<stet-root popover="manual">`, appends it to `document.documentElement`, calls `showPopover()` so it sits in the top layer, and resets it with `all: initial; position: fixed; inset: 0; pointer-events: none; overflow: visible; background: transparent; border: 0; padding: 0; margin: 0`. Children that need clicks set `pointer-events: auto`.
  - `state.mode: Signal<'idle' | 'comment'>`, `state.error: Signal<string | null>`, `state.project`, `state.me` (author or null), `state.name`.
  - `state.pick(el: Element, clientX: number, clientY: number): void`. In this task it only leaves comment mode. Task 7 makes it open the composer.
  - `main.ts` boot order: read config, device id, review code; `api.boot()`; on success mount and render `App`; on `ApiError` 401 clear the stored review code and stop without mounting; on any other error mount and show the error line.
  - Launcher: the bottom-centre pill from the Look section, with a button labelled "Comment" whose `aria-pressed` reflects the mode.
  - Shortcut: `C` toggles the mode and `Escape` leaves it. Ignored when `config.shortcut` is false, when a modifier key is held, or when the event target (using `composedPath()[0]`) is an `input`, `textarea`, `select` or inside `[contenteditable]`.
  - Picker: in comment mode, a full-viewport transparent layer captures `pointermove` and `click`. It finds the element under the pointer with `document.elementsFromPoint`, skipping `<stet-root>`, and draws a 2 px outline box over its bounding rect. The page cursor is a crosshair through the layer's own style only. A click calls `state.pick(el, clientX, clientY)` and never reaches the page.
  - `seed-local.ts` applies local migrations and inserts a project with fixed values: key `pk_e2e_000000000000000000000`, review code `e2e-review-code1`, allowed origins `[]`.
  - `playwright.config.ts` `webServer` starts `wrangler dev --local --port 8787` in `packages/api` after running the seed, and a static server for `e2e/fixtures` on port 4173. Fixtures load `http://localhost:8787/loader.js`.
  - `e2e/helpers.ts`: `openWithReview(page, fixture)` navigates with `?review=e2e-review-code1`, and `stet(page)` returns a locator scoped inside the shadow root.

- [ ] **Step 1: Write the failing end-to-end tests** in `mode.spec.ts`:

```ts
test('plain url loads nothing', async ({ page }) => {
  const requests: string[] = []
  page.on('request', r => requests.push(r.url()))
  await page.goto('http://localhost:4173/basic.html')
  await expect(page.locator('stet-root')).toHaveCount(0)
  expect(requests.some(u => u.includes('/widget.js') || u.includes('/v1/'))).toBe(false)
})

test('review link turns comments on and cleans the url', async ({ page }) => {
  await openWithReview(page, 'basic.html?tab=2')
  await expect(stet(page).getByRole('button', { name: 'Comment' })).toBeVisible()
  expect(page.url()).toBe('http://localhost:4173/basic.html?tab=2')
  await page.reload()
  await expect(stet(page).getByRole('button', { name: 'Comment' })).toBeVisible()
})

test('c toggles comment mode but not while typing', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  const button = stet(page).getByRole('button', { name: 'Comment' })
  await page.keyboard.press('c')
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await page.locator('#name-input').click()
  await page.keyboard.type('cc')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#name-input')).toHaveValue('cc')
  await page.locator('#editable').click()
  await page.keyboard.type('c')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
})

test('clicks in comment mode do not reach the page', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await page.keyboard.press('c')
  await page.locator('#counter-button').click({ force: true })
  await expect(page.locator('#counter')).toHaveText('0')
})

test('hostile page styles do not affect the widget', async ({ page }) => {
  await openWithReview(page, 'hostile.html')
  const button = stet(page).getByRole('button', { name: 'Comment' })
  await expect(button).toBeVisible()
  const pill = await stet(page).getByRole('toolbar', { name: 'Stet' }).boundingBox()
  expect(pill!.height).toBe(40)
  expect(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 36)?.tagName)).toBe('STET-ROOT')
})

test('the widget changes nothing in the page', async ({ page }) => {
  await page.goto('http://localhost:4173/basic.html')
  const plain = await page.evaluate(() => document.body.outerHTML)
  await openWithReview(page, 'basic.html')
  await page.keyboard.press('c')
  await page.mouse.move(200, 200)
  expect(await page.evaluate(() => document.body.outerHTML)).toBe(plain)
})
```

`hostile.html` includes `* { all: unset !important }`, `button { display: none !important }`, a header with `z-index: 2147483647; position: fixed; inset: 0`, and `html { font-size: 30px }`. `basic.html` has a heading, a card list with `data-testid` on each card, `#name-input`, `#editable` (contenteditable), `#counter-button` that increments `#counter`, and a long scrolling section.

- [ ] **Step 2: Run them.** `bunx playwright test` in `packages/widget`. Expected: FAIL.
- [ ] **Step 3: Implement.** Styles are imported with `?inline` and injected into the shadow root with a constructed stylesheet. Sizes in `styles.css` are in `px`, never `rem`, so the page's root font size cannot scale them.
- [ ] **Step 4: Run them.** Expected: PASS. Unit tests still pass.
- [ ] **Step 5: Commit.** `git commit -m "feat(widget): host, launcher and comment mode"`

---

### Task 7: Composer, creating a thread, and pins that stay put

**Files:**
- Create: `packages/widget/src/track.ts`, `packages/widget/src/ui/{Composer.tsx,Pins.tsx}`, `packages/widget/e2e/pins.spec.ts`
- Modify: `packages/widget/src/{state.ts,ui/App.tsx}`
- Test: `packages/widget/test/track.test.ts`

**Interfaces:**
- Consumes: `buildAnchor`, `resolveAnchor`, `buildRecord`, `api.createThread`, `api.listThreads`, `pagePath` and `sizeLabel` from `@stet/shared`.
- Produces:
  - `state.threads: Signal<ThreadSummary[]>`, `state.draft: Signal<{ el: Element; x: number; y: number } | null>`, `state.pick(el, x, y)` sets the draft, `state.submitDraft(body, name)`.
  - `pinPoint(anchor: Anchor, el: Element): { x: number; y: number; visible: boolean }`. The viewport point at the anchor's offsets inside the element's bounding rect. `visible` is false when the element has no box (`display: none`, zero size) or is fully clipped by a scrolling ancestor.
  - `clusterPins(points: { id: string; x: number; y: number }[], radius = 14): { ids: string[]; x: number; y: number }[]`. Pins within the radius of each other merge into one with a count.
  - `startTracking(onChange: () => void): () => void`. Calls `onChange` at most once per animation frame on `scroll` (capture, so inner scrollers count), `resize`, a `ResizeObserver` on `document.documentElement`, and a `MutationObserver` on `document.body` (childList, subtree, attributes), ignoring mutations inside `<stet-root>`.
  - Composer: a card placed next to the picked point, flipped to stay inside the viewport. A name field shown only when `storage.name()` is null, a textarea, "Cancel" (secondary) and "Comment" (primary, black). `Enter` with Cmd or Ctrl submits. Submitting with an empty body does nothing.
  - On submit the widget sends: `pageUrl` (current `location.href` cut to 2000), `anchor`, `element` from `buildRecord`, `viewport` (`innerWidth`, `innerHeight`), `theme` (`dark` when `matchMedia('(prefers-color-scheme: dark)')` matches, else `light`), `userAgent` (cut to 512), `deployVersion`, `kind: null`, `body`, `authorName`. On success it saves the name, adds the thread to `state.threads`, leaves comment mode and opens the new thread.
  - Pins: one 24 px round marker per open thread on this page (`thread.pagePath === pagePath(location.href)`) whose anchor resolves and is visible, in the author's colour with their initials, or the count for a cluster. Each is a button labelled `Comment by <name>`.

- [ ] **Step 1: Write the failing unit tests**

```ts
expect(clusterPins([{ id: 'a', x: 10, y: 10 }, { id: 'b', x: 18, y: 12 }, { id: 'c', x: 200, y: 200 }]))
  .toEqual([{ ids: ['a', 'b'], x: 14, y: 11 }, { ids: ['c'], x: 200, y: 200 }])
```

and a `pinPoint` test with a stubbed `getBoundingClientRect` (`{ left: 100, top: 50, width: 200, height: 100 }`, offsets 50 and 50 give `{ x: 200, y: 100, visible: true }`; a zero-size rect gives `visible: false`).

- [ ] **Step 2: Write the failing end-to-end tests** in `pins.spec.ts`:

```ts
test('pin a comment and find it again after reload', async ({ page }) => {
  await openWithReview(page, 'basic.html')
  await page.keyboard.press('c')
  await page.locator('[data-testid=card-2]').click({ force: true })
  await stet(page).getByLabel('Your name').fill('Rodrigo')
  await stet(page).getByLabel('Comment').fill('Too tight')
  await stet(page).getByRole('button', { name: 'Comment', exact: true }).click()
  const pin = stet(page).getByRole('button', { name: 'Comment by Rodrigo' })
  await expect(pin).toBeVisible()
  await page.reload()
  await expect(pin).toBeVisible()
  const card = await page.locator('[data-testid=card-2]').boundingBox()
  const p = await pin.boundingBox()
  expect(p!.x).toBeGreaterThan(card!.x - 24)
  expect(p!.x).toBeLessThan(card!.x + card!.width + 24)
})

test('the pin follows its element on scroll and reflow', async ({ page }) => { /* scroll 300, compare pin y delta with element y delta within 1px; then setViewportSize 500 wide and check the pin is still inside the card */ })
test('the name is asked once', async ({ page }) => { /* second comment shows no name field */ })
test('a pin hides when its element is hidden and returns when shown', async ({ page }) => { /* toggle display via page.evaluate */ })
test('the saved record has no typed field values', async ({ page }) => { /* type into #name-input, comment on its parent form, intercept the POST body and assert the typed text is absent */ })
```

Each `/* */` body is to be written out as real assertions following its description.

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(widget): composer and pins"`

---

### Task 8: The thread card

**Files:**
- Create: `packages/widget/src/ui/ThreadCard.tsx`, `packages/widget/e2e/thread.spec.ts`
- Modify: `packages/widget/src/state.ts`

**Interfaces:**
- Consumes: `api.getThread`, `reply`, `editComment`, `deleteComment`, `deleteThread`, `resolve`, `reopen`.
- Produces:
  - `state.openThreadId: Signal<string | null>`, `state.openDetail: Signal<ThreadDetail | null>`, `state.open(id)`, `state.close()`.
  - Clicking a pin opens a card beside it, kept inside the viewport: the author, relative time ("2h ago", "Dec 21"), each comment, "edited" beside an edited one, a reply field, and "Resolve". For a cluster the card first lists its threads.
  - Reactions under each comment as described in the Look section, using `api.react`. The change shows at once and is rolled back with the card's error line if the request fails. If the viewer has no saved name yet, the first reaction asks for it in the card the same way the composer does.
  - A comment the viewer wrote (`mine`) has "Edit" and "Delete". Deleting asks once in the card ("Delete this comment?" with "Cancel" and "Delete"), never with `window.confirm`.
  - Resolving closes the card and removes the pin. A resolved thread opened from the sidebar shows "Reopen" in place of "Resolve".
  - A collapsed "History" line at the bottom of the card lists events in order as plain sentences: "Rodrigo commented", "Nico replied", "Nico resolved", each with its time.
  - Opening a thread calls `storage.markSeen` with its `lastActivityAt`.
  - Any `ApiError` from an action shows one line in the card ("Couldn't save. Try again.") and leaves the typed text in place.
  - `Escape` closes the card. Focus moves into the card when it opens and returns to the pin when it closes.

- [ ] **Step 1: Write the failing end-to-end tests** in `thread.spec.ts`, using two browser contexts for two people:

```ts
test('reply, edit, delete, resolve and reopen', async ({ browser }) => {
  // A creates a thread. B opens the same page, clicks the pin, replies "Agree".
  // A reloads: sees 2 comments. A has no Edit on B's comment.
  // B edits to "Agreed": "edited" shows. B deletes it: 1 comment remains.
  // B resolves: the pin disappears for B and, after reload, for A.
  // History lists: commented, replied, edited, deleted, resolved — in that order.
})
test('react, see someone else's reaction, and take yours back', async ({ browser }) => {
  // A reacts 👍 on a comment: chip "👍 1" with the active border. B opens the thread: sees "👍 1" without the border, clicks it: "👍 2".
  // A reloads: "👍 2". A clicks the chip: "👍 1", no border. Hovering the chip shows B's name.
  // The thread is not marked unread for A by B's reaction.
})
test('a failed save keeps the typed text', async ({ page }) => {
  // route POST **/comments to abort, type a reply, submit, expect the error line and the textarea still holding the text
})
test('escape closes the card and focus returns to the pin', async ({ page }) => { /* ... */ })
```

Write each out as real assertions.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(widget): thread card"`

---

### Task 9: The sidebar

**Files:**
- Create: `packages/widget/src/ui/Sidebar.tsx`, `packages/widget/e2e/sidebar.spec.ts`, `packages/widget/e2e/fixtures/other.html`
- Modify: `packages/widget/src/{state.ts,ui/Launcher.tsx,ui/App.tsx}`
- Test: `packages/widget/test/sidebar.test.ts`

**Interfaces:**
- Produces:
  - The pill's second button, "Comments", with the count of open threads. It opens the floating comments card from the Look section (340 px, top right; a bottom sheet under 640 px).
  - `groupThreads(threads: ThreadSummary[], ctx: { path: string; resolved: (t) => 'pinned' | 'hidden' | 'missing' }): { here: ThreadSummary[]; notOnScreen: ThreadSummary[]; otherPages: ThreadSummary[] }`. `here` are threads on this page whose element resolves (pinned or hidden). `notOnScreen` are threads on this page whose anchor does not resolve. `otherPages` are the rest. Each group keeps newest `lastActivityAt` first.
  - `filterThreads(threads, opts: { query: string; showResolved: boolean; onlyMine: boolean; myId: string | null })`. `query` matches the element text and the author name, case-insensitive. Resolved threads are dropped unless `showResolved`. `onlyMine` keeps `createdBy.id === myId`.
  - `isUnread(t: ThreadSummary, seen: Record<string, number>, myId: string | null): boolean`. True when `seen[t.id]` is missing or lower than `lastActivityAt`, except for a thread the viewer created that has one comment.
  - The card shows a search field, the "Open" and "Resolved" segmented control (which sets `showResolved`) and an "Only mine" switch, then the groups with plain headings: no heading for `here`, "Not on screen" and "Other pages". Each row has the author, relative time, the first 120 characters of the element text in quotes, the comment count, a size label (phone, tablet or desktop), and a dot when unread.
  - Clicking a row in `here` scrolls its element into view and opens its card. In `notOnScreen` it opens the card docked in the panel with the saved element text. In `otherPages` it is a link to `thread.pageUrl`.
  - With "Show resolved" on, resolved threads on this page also draw pins at 40% opacity.
  - The list is fetched with status `all`, once, and filtered in the widget.

- [ ] **Step 1: Write the failing unit tests** for `groupThreads`, `filterThreads` and `isUnread`, covering: a thread on another path goes to `otherPages`; a missing element goes to `notOnScreen`; `query` "tight" matches element text "Too tight spacing" and not "Loose"; resolved hidden by default; `onlyMine`; unread true with no seen entry, false after `markSeen`, true again when `lastActivityAt` rises, false for the viewer's own fresh thread.

- [ ] **Step 2: Write the failing end-to-end tests** in `sidebar.spec.ts`:

```ts
test('a removed element is listed under Not on screen with its text', async ({ page }) => {
  // comment on card-3, then page.evaluate removes card-3 and reload with ?remove=card-3 (the fixture reads it and removes the node)
  // expect no pin; open Comments; expect heading "Not on screen" and a row containing the card's text; click it; the card opens in the panel
})
test('a thread from another page links to its exact url and draws no pin here', async ({ page }) => {
  // comment on other.html?option=b; open basic.html; no pin; under "Other pages" the row's href is http://localhost:4173/other.html?option=b
})
test('resolved threads appear only with Show resolved, faded', async ({ page }) => { /* ... */ })
test('search and Only mine narrow the list', async ({ browser }) => { /* two people */ })
test('an unread dot clears when the thread is opened', async ({ browser }) => { /* B replies, A reloads, dot shows, A opens, dot gone */ })
```

Write each out as real assertions.

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(widget): sidebar"`

---

### Task 10: Staying in sync, and failing quietly

**Files:**
- Create: `packages/widget/src/sync.ts`, `packages/widget/e2e/sync.spec.ts`, `packages/widget/e2e/fixtures/spa.html`
- Modify: `packages/widget/src/{state.ts,main.ts}`
- Test: `packages/widget/test/sync.test.ts`

**Interfaces:**
- Produces:
  - `startSync(refresh: () => Promise<void>, opts?: { intervalMs?: number }): () => void`. Calls `refresh` every 30 seconds while `document.visibilityState === 'visible'`, and once when the tab becomes visible or the window gains focus if the last refresh was more than 5 seconds ago. Never runs two refreshes at once. After a failed refresh it backs off: 30 s, 60 s, 120 s, then stays at 300 s, and returns to 30 s after a success.
  - `watchRoute(onChange: (href: string) => void): () => void`. Fires on `popstate`, `hashchange`, and after `history.pushState` or `replaceState`. It detects those two by comparing `location.href` on each tracking tick and on a 500 ms timer, without replacing the page's `history` methods.
  - On a route change the widget closes any open card and draft, and recomputes which threads belong to the page. It does not refetch.
  - A refresh that fails with 401 clears the stored review code, unmounts the widget and stops syncing. Any other failure sets `state.error` to "Can't reach Stet. Retrying." shown as one line above the launcher, cleared on the next success.
  - No error from the widget's own code may reach `window.onerror`: `main.ts` wraps boot, and every event handler and timer callback the widget registers goes through one `safe(fn)` wrapper that logs to `console.warn` with a `[stet]` prefix.

- [ ] **Step 1: Write the failing unit tests** with fake timers: the interval fires every 30 s; nothing fires while hidden; becoming visible after 10 s triggers one refresh, after 2 s none; a slow refresh is not overlapped; the back-off sequence 30, 60, 120, 300, 300 after failures and back to 30 after a success.

- [ ] **Step 2: Write the failing end-to-end tests** in `sync.spec.ts`:

```ts
test('a comment from someone else appears without a reload', async ({ browser }) => { /* B comments; A triggers a focus event; A sees the pin */ })
test('pins follow a client-side route change', async ({ page }) => { /* spa.html: comment on route /a, click the in-page link to /b via pushState: pin gone and thread under "Other pages"; back: pin returns */ })
test('an unreachable api shows one quiet line and no page error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await openWithReview(page, 'basic.html')
  await page.route('**/v1/**', r => r.abort())
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))   // after advancing past the 5 s guard
  await expect(stet(page).getByText("Can't reach Stet. Retrying.")).toBeVisible()
  expect(errors).toEqual([])
})
test('a replaced review code removes the widget and forgets the code', async ({ page }) => {
  // route **/v1/** to 401 review_code_required, trigger a refresh: stet-root is gone; reload without ?review: still gone and no /v1 request is made
})
```

Write each out as real assertions.

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(widget): sync and quiet failure"`

---

### Task 11: Dialogs and touch

**Files:**
- Modify: `packages/widget/src/{host.ts,ui/Picker.tsx,ui/Composer.tsx,ui/styles.css}`
- Create: `packages/widget/e2e/{dialogs.spec.ts,touch.spec.ts}`, `packages/widget/e2e/fixtures/dialogs.html`

**Interfaces:**
- Produces:
  - **Focus-trapping dialogs** (the kind most React libraries build: a `div[role=dialog]`, focus pulled back on `focusin`, `pointer-events: none` on `body`). The host stops `focusin`, `focusout`, `keydown`, `keyup` and `pointerdown` events from leaving it (`stopPropagation` in the bubble phase on the host), so a page-level trap never sees focus move into the widget. The host's own `pointer-events` rules already override the body's.
  - **Native modal dialogs** (`dialog.showModal()`), which make everything outside them inert. While one is open, the host is appended as the last child of the topmost open modal dialog and moved back to `document.documentElement` when it closes. Detection: the tracking tick checks `document.querySelectorAll('dialog[open]')` and `matches(':modal')`. This is the one permitted change to the page's DOM, and it is removed on close.
  - The shortcut still works while either kind of dialog is open.
  - **Touch.** With a coarse pointer (`matchMedia('(pointer: coarse)')`), comment mode has no hover outline. The first tap selects the element under the finger and shows the outline, and the composer opens for it. The composer is docked to the bottom of the visual viewport and moves above the on-screen keyboard using `window.visualViewport` (`height` and `offsetTop`). Pins and launcher buttons have a 44 px hit area.

- [ ] **Step 1: Write the failing end-to-end tests**

```ts
// dialogs.spec.ts — dialogs.html has a "trap" dialog built as described above and a native <dialog>
test('comment inside a focus-trapping dialog', async ({ page }) => {
  // open it, press c, click a button inside it, type in the composer: the text lands in the composer (focus was not pulled back), submit, pin appears over the dialog
})
test('comment inside a native modal dialog', async ({ page }) => {
  // dialog.showModal(); press c; click inside; type; submit; pin visible; close the dialog: stet-root is back under <html> and the dialog's children are as before
})

// touch.spec.ts — test.use({ ...devices['iPhone 14'] })
test('tap to pick, composer stays in view, comment saves', async ({ page }) => {
  // tap the launcher, tap a card, composer visible within the viewport, fill, submit, pin visible; saved thread has viewport.width 390 and the sidebar row says "phone"
})
test('launcher and pins have a 44px hit area on touch', async ({ page }) => { /* ... */ })
```

Write each out as real assertions.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the whole end-to-end suite.** Expected: PASS, including Task 6's "changes nothing in the page" test.
- [ ] **Step 5: Commit.** `git commit -m "feat(widget): dialogs and touch"`

---

### Task 12: Ship it and try it on a real page

**Files:**
- Modify: `README.md`, `packages/api/package.json` (deploy script builds the widget first)

- [ ] **Step 1: Check sizes.** `bun run build`, then `gzip -c packages/widget/dist/widget.js | wc -c` is under 61440 and `wc -c packages/widget/dist/loader.js` is under 2048.
- [ ] **Step 2: Run everything.** `bun run test`, the Playwright suite, the type check and Biome. All clean.
- [ ] **Step 3: Ask the user to confirm** applying the new migration to the live database and deploying the Worker with the widget to `https://stet.afnizarnur.workers.dev`.
- [ ] **Step 4: Deploy.** First apply the reactions migration to the live database: `bunx wrangler d1 migrations apply stet --remote` in `packages/api`. Then `bun run --cwd packages/api deploy`. Then `curl -I https://stet.afnizarnur.workers.dev/loader.js` returns 200 with `content-type` JavaScript, and `/health` still answers.
- [ ] **Step 5: Try it on a throwaway page.** Through the MCP, `create_project` named "Stet demo" with the allowed origin of one static test page (a fixture copied to any static host the user chooses, or `localhost`). Paste the snippet, open the review link, leave a comment, then `list_threads` through the MCP shows it and `resolve` removes its pin on the next focus.
- [ ] **Step 6: Update the README.** How to add Stet to a prototype (the snippet, the optional `data-stet-version` and `data-stet-shortcut="off"`, `data-stet-ignore`), what a reviewer does, and the known limits from the spec's "left out on purpose" list.
- [ ] **Step 7: Commit.** `git commit -m "docs: widget usage"`. Ask before pushing and before opening a pull request.

---

## Set aside for now, not planned

- Design values and token names on a comment (`element.values`).
- Uploaded avatar pictures, which need sign-in.
- The kind picker, the "keep this" pin and filtering by kind.
- Before and after: the live comparison, saving `resolved-changes`, and running it only when size and theme match.
- The size filter in the list and the "Made at phone size" message for elements hidden at the current width.

The backend already supports all of these, so they can be added later without changing it.
