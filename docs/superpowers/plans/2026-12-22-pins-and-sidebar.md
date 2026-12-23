# Pins, Unread and Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Tack's pins, unread marks, thread card and sidebar behave like Figma's comments on prototypes that switch states.

**Architecture:** The API gains three additive things: a `spot` inside the stored anchor, the first and latest comment on thread summaries, and one position endpoint. The widget gets small pure modules (state key, unread, spot, order, link) that `state.ts`, `App`, `Pins`, `Sidebar` and `ThreadCard` use. No database migration.

**Tech Stack:** bun workspace, TypeScript, Preact + signals, Hono on Cloudflare Workers, D1 with Drizzle, zod, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-pins-and-sidebar-design.md`

## Global Constraints

- API changes only add fields and routes. A cached older widget must keep working. No D1 migration. No new dependency.
- Moving a pin never changes `lastActivityAt`, unread, or list order. Anyone with the review link can move any pin.
- State key = query string without order, `review`, `tack`, `tack-*` (script test params) and `utm_*`.
- All visual values live in `styles.css` as `--tack-*` tokens, light and dark. Tack's own neutral look, not Umia DS.
- Every page listener goes through `safe()`. Tack never stops or changes the prototype's own events in idle mode.
- Copy is plain sentence case. Exact strings: "Other states", "Place on page", "Copy link", "Resolved by {name}, {time}".
- Commits are signed. If 1Password refuses, stop and ask Afnizar; never pass `--no-gpg-sign`.
- Don't deploy, push or open a PR without asking.
- Commands run from the repo root. One unit file: `bun run --cwd packages/widget test test/<file>`. One browser file: `bun run --cwd packages/widget test:e2e e2e/<file> --project=chromium`.

## Review Focus

1. A page that renders late: the pin must not flash at its saved spot and then jump to its element. (Task 5)
2. A saved spot below the end of a page that got shorter: the pin stays reachable. (Task 5)
3. A sync landing in the middle of a drag: the pin stays under the pointer, and the drop wins. (Task 6)
4. A page that calls `element.click()` itself while a thread is open: the thread stays open. (Task 7)
5. A comment link whose element appears late or never: the thread still opens, in the sidebar if needed. (Task 8)

## Files

- `packages/shared/src/types.ts`: `Spot`, `CommentPreview`, `MoveThreadInput`, `RefreshSpotInput`, new summary fields.
- `packages/api/src/services/threads.ts`, `routes/public.ts`: previews in the list, position endpoint.
- New in `packages/widget/src/`: `state-key.ts`, `unread.ts`, `spot.ts`, `order.ts`, `link.ts`, `outside.ts`, `ui/drag.ts`.
- Changed in `packages/widget/src/`: `state.ts`, `api.ts`, `track.ts`, `sync.ts`, `keys.ts`, `loader-lib.ts`, `loader.ts`, `main.ts`, `thread.ts`, `ui/App.tsx`, `ui/Pins.tsx`, `ui/Sidebar.tsx`, `ui/ThreadCard.tsx`, `ui/Launcher.tsx`, `ui/Picker.tsx`, `ui/styles.css`.

---

### Task 1: API: previews and position

**Files:** Modify shared `types.ts`, API `services/threads.ts`, `routes/public.ts`. Test: `packages/api/test/threads.test.ts`, new `packages/api/test/position.test.ts`.

**Interfaces (produces):**

```ts
Spot = { x: number /* 0..1 of page width */, y: number /* px from page top, 0..1_000_000 */ }
Anchor.spot?: Spot
CommentPreview = { author: Person, body: string, createdAt: number }
ThreadSummary.firstComment: CommentPreview | null
ThreadSummary.latestComment: CommentPreview | null   // same as first when there is one comment
MoveThreadInput = { anchor: Anchor /* spot required */, element: ElementRecord, pageUrl, viewport }
RefreshSpotInput = { spot: Spot, was: { selector: string, offsetX: number, offsetY: number } }
moveThread(env, project, threadId, input: MoveThreadInput, viewer?): Promise<ThreadDetail>
refreshSpot(env, project, threadId, input: RefreshSpotInput): Promise<void>
PATCH /v1/threads/:id/position  -> 200 ThreadDetail for a move, 204 for a refresh
```

- [ ] **Step 1: Failing tests.** In `threads.test.ts`: a thread with three comments lists `firstComment.body === 'one'` and `latestComment.body === 'three'`; after deleting the third, latest is `'two'`; the preview has the author's name and `isAgent`. In `position.test.ts`:
  - a move from another device returns 200; `anchor`, `element.text`, `pageUrl`, `pagePath`, `viewport` and `size` are the new ones; `lastActivityAt` and `events` are unchanged
  - a move to a `pageUrl` on a disallowed origin, or without `anchor.spot`, returns 400 `invalid_input`
  - a refresh with a matching `was` returns 204 and changes only `anchor.spot`
  - a refresh whose `was` no longer matches returns 409 `moved` and changes nothing
  - an unknown, deleted or other project's thread returns 404
  - a thread stored without `spot` still lists and reads
- [ ] **Step 2:** Run `bun run --cwd packages/api test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Previews come from one extra query over the listed ids (batched to D1's bound-parameter limit), not one per thread. `refreshSpot` updates with `where anchor = <the anchor it read>`, so a move in between wins and it answers 409. `pagePath` and element caps reuse what `createThread` does.
- [ ] **Step 4:** Run API tests and `bun run typecheck`; add the two fields to test fixtures that build a `ThreadSummary`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): comment previews and pin positions`.

### Task 2: Unread and the active pin

**Files:** Create `unread.ts`. Modify `state.ts` (`toSummary`, `reply`, `summaryKey`), `ui/Pins.tsx`, `ui/Launcher.tsx`, `ui/Sidebar.tsx`, `ui/styles.css`. Test: `test/unread.test.ts`, `test/sidebar.test.ts`, `e2e/sidebar.spec.ts`.

**Interfaces:**
- Consumes: `latestComment` (Task 1).
- Produces: `isUnread(t: ThreadSummary, seen: Record<string, number>, myId: string | null, openId: string | null): boolean` in `unread.ts` (moved out of `Sidebar.tsx`). `toSummary` fills both previews from `comments`.

- [ ] **Step 1: Failing unit tests** for `isUnread`: newest comment by someone else after `seen` is true; the same but `openId === t.id` is false; my own newest comment is false; a resolve, edit or move after `seen` with no new comment is false; never opened and by someone else is true; `latestComment: null` is false.
- [ ] **Step 2: Failing browser test** "a reply marks the pin, the toolbar and the row, and opening clears all three". Labels: pin `Comment by Ann, new reply`, cluster `2 comments, 1 with a new reply`, toolbar `Comments, 1 open, new replies`.
- [ ] **Step 3: Implement.** Dot markup is `<span class="dot">` in all three places. `reply()` updates `latestComment` locally.
- [ ] **Step 4: Style the active pin.** Stronger than hover and focus, raised above other pins with `z-index`; colours from the person's colour. Look at default, hover, focus, unread, active, cluster, agent and resolved, in light and dark, and adjust.
- [ ] **Step 5:** Run both files. Expected: PASS. Commit `feat(widget): show unread on pins and toolbar, clearer active pin`.

### Task 3: Comment text in the sidebar, no history in the card

**Files:** Modify `ui/Sidebar.tsx`, `ui/ThreadCard.tsx`, `thread.ts`, `ui/styles.css`. Test: `test/sidebar.test.ts`, `test/thread.test.ts`, `e2e/sidebar.spec.ts`, `e2e/thread.spec.ts`.

**Interfaces:** Consumes the previews. Produces `resolvedLine(t: ThreadSummary, now: number): string | null` in `thread.ts`.

- [ ] **Step 1: Failing tests.** `ThreadRow` renders the first comment's body, and `Ben: Agreed` style latest reply only when `commentCount > 1`; it renders no element text or tag. `rowLabel` reads author, time, comment, latest reply, count, size, page, unread. `filterThreads` matches the first comment, latest reply, author and path, and no longer element text. `resolvedLine` returns `Resolved by Nico, 2h ago`, and null when open. The thread card has no "History" button.
- [ ] **Step 2: Implement.** First comment clamps to two lines, latest reply to one, both `dir="auto"`. Remove `historySentence`, `updatesText`, the history markup, its state, its styles and its tests. The resolved line sits after the last comment. The card's header is unchanged.
- [ ] **Step 3:** Run the four files. Expected: PASS. Commit `feat(widget): lead with the comment in the list, drop history`.

### Task 4: States

**Files:** Create `state-key.ts`. Modify `sync.ts` (`watchRoute`), `state.ts`, `main.ts`, `ui/Pins.tsx`, `ui/App.tsx`, `ui/Sidebar.tsx`. Test: `test/state-key.test.ts`, `test/sidebar.test.ts`, `e2e/sync.spec.ts`; new fixture `e2e/fixtures/states.html` (buttons that `pushState` `?state=a|b`, a shared header, one panel per state, and a tab that swaps content with no URL change).

**Interfaces (produces):**

```ts
stateKey(href: string): string                       // state-key.ts; '' when nothing is left
state.stateKey: Signal<string>
threadsHere(threads, path, key, status = 'open'): ThreadSummary[]
Groups = { here, notOnScreen, otherStates, otherPages }
stateHref(pageUrl: string, currentHref: string): string | null  // saved path, query and #/ hash on the current origin
```

- [ ] **Step 1: Failing unit tests.** `?b=2&a=1` equals `?a=1&b=2`; `review`, `tack`, `tack-key`, `utm_source` are ignored; repeated keys keep their order; a malformed `%` does not throw; `#x` is ignored. `groupThreads` puts a same-path, other-key thread in `otherStates` whatever its anchor status.
- [ ] **Step 2: Failing browser tests** on `states.html`: a comment on the shared header in state a has no pin in b and returns in a; switching state closes the open thread and keeps a half typed reply for reopening; an unsent new comment stays open and saves the state it was picked on. Change `a query or hash change on the same page closes nothing` to cover the hash and `utm_*` only.
- [ ] **Step 3: Implement.** `watchRoute` fires when path or state key changes. The sidebar shows "Other states" between "Not on screen" and "Other pages", as links from `stateHref`. Remove `variantHref` and "Open where it was made".
- [ ] **Step 4:** Run the files. Expected: PASS. Commit `feat(widget): keep pins on the state they were left on`.

### Task 5: Saved spots

**Files:** Create `spot.ts`. Modify `anchor/build.ts`, `track.ts`, `api.ts`, `state.ts`, `ui/App.tsx`, `ui/Pins.tsx`, `ui/ThreadCard.tsx`, `ui/Sidebar.tsx`. Test: `test/spot.test.ts`, `test/track.test.ts`, `test/state.test.ts`, `e2e/pins.spec.ts`.

**Interfaces (produces):**

```ts
spotAt(clientX: number, clientY: number): Spot
spotPoint(spot: Spot): { x: number; y: number }      // viewport coords, clamped inside the current page
needsRefresh(t: ThreadSummary, now: Spot, width: number): boolean
AnchorStatus = 'pinned' | 'spot' | 'clipped' | 'hidden' | 'missing'
points(...): { id; x; y; faded?: true }[]
SPOT_GRACE_MS = 1000, REFRESH_DISTANCE = 24, MAX_REFRESHES = 10
api.refreshSpot(id, RefreshSpotInput), api.move(id, MoveThreadInput)
```

- [ ] **Step 1: Failing unit tests.** `buildAnchor` includes a spot; `spotPoint` clamps a spot below the page end so the whole pin is on the page; `needsRefresh` is true with no spot, true over 24 px on the same size label, false on another size label; the anchor cache returns no point for the first 1000 ms an element is missing, then a faded one with status `'spot'`; an element in a closed dialog stays `'hidden'` or `'missing'` with no point.
- [ ] **Step 2: Failing browser tests.** Remove an element: its pin stays within 2 px, faded, and opens its card beside it. An element added 400 ms after load never shows a faded pin. An old thread with no spot gets one after a visit, and after removing its element on the next visit the pin is there. A thread with no spot and no element is under "Not on screen". A 409 on refresh shows nothing to the user.
- [ ] **Step 3: Implement.** Refreshes run once, 2 s after the first list load, only for `'pinned'` threads, one attempt per thread per page load, at most 10. The grace period schedules its own redraw. Faded pins cluster only with faded pins. `rowAction('spot')` is `'page'`.
- [ ] **Step 4:** Run the files. Expected: PASS. Commit `feat(widget): keep a pin in place when its element is gone`.

### Task 6: Move pins

**Files:** Create `ui/drag.ts`. Modify `state.ts`, `ui/Pins.tsx`, `ui/App.tsx`, `ui/Picker.tsx`, `ui/ThreadCard.tsx`, `ui/Launcher.tsx`, `ui/styles.css`. Test: `test/state.test.ts`, `e2e/pins.spec.ts`, `e2e/touch.spec.ts`.

**Interfaces (produces):**

```ts
usePinDrag(opts: { onDrop(id: string, x: number, y: number): void }): { dragging: { id; x; y } | null; bind(id: string): PointerHandlers }
state.movePin(id: string, el: Element, x: number, y: number): Promise<boolean>
state.placing: Signal<string | null>
state.startPlacing(id: string): void
```

- [ ] **Step 1: Failing state tests.** `movePin` updates the summary at once; a failed save restores the old anchor, page and element and shows the notice from `saveErrorText`; a refresh that lands during the save does not undo it; unread and `lastActivityAt` stay the same.
- [ ] **Step 2: Failing browser tests.** Drag to another element and reload: the pin is there, and follows that element. Drag to empty page: it stays there. Movement under 4 px (mouse) or 10 px (touch) is a click. Esc during a drag puts it back. A drag never toggles the card, and an open card follows the pin. A sync during a drag does not move the pin. A failed save puts it back with a notice. Dropping on Tack's own toolbar uses the page underneath. "Place on page" moves a lost thread with a click and opens it; Esc leaves without a change. A cluster cannot be dragged. Moving in state b makes the thread belong to b.
- [ ] **Step 3: Implement.** The drop point is the pin's tip, keeping the grab offset and staying inside the window. Use pointer capture and `touch-action: none` on pins; `targetAt` finds the element, `document.body` when there is none. The dragged id is left out of clustering. Placing reuses comment mode with the hint "Click where this comment belongs"; `leaveMode` clears it. The More menu now shows for everyone; "Delete thread" stays creator-only.
- [ ] **Step 4:** Run the files plus `--project=touch` and `--project=firefox`. Expected: PASS. Commit `feat(widget): drag pins and place them by hand`.

### Task 7: Click outside

**Files:** Create `outside.ts`. Modify `state.ts`, `main.ts`. Test: `e2e/thread.spec.ts`, `e2e/pins.spec.ts`, `test/state.test.ts`.

**Interfaces (produces):** `installOutside(state: State): () => void`; `state.pageClicked(): void`.

- [ ] **Step 1: Failing browser tests.** Clicking a page button closes the thread and the button's handler runs once. It works when the page stops propagation of its clicks. A half typed reply and a half typed edit are there on reopening. Focus stays where the page click put it. Clicking another pin switches threads. Scrolling, and dragging to select text, keep the thread open. A cluster list closes. A thread docked in the sidebar stays. An empty new comment closes, one with text or a typed name stays. `element.click()` from page code closes nothing.
- [ ] **Step 2: Implement.** A window capture `click` listener that only observes: ignore events from the host, untrusted events, movement over `TAP_SLOP` since `pointerdown`, and clicks in comment mode. `pageClicked` resets without a focus request. On touch, tapping the page with an empty new comment still re-picks, as today.
- [ ] **Step 3:** Run the files. Expected: PASS. Commit `feat(widget): close a thread by clicking the page`.

### Task 8: Comment links

**Files:** Create `link.ts`. Modify `loader-lib.ts`, `loader.ts`, `main.ts`, `state.ts`, `ui/App.tsx`, `ui/ThreadCard.tsx`, `ui/Sidebar.tsx`. Test: `test/link.test.ts`, `test/loader.test.ts`, `test/loader-run.test.ts`, `e2e/sidebar.spec.ts`.

**Interfaces (produces):**

```ts
commentLink(pageUrl: string, threadId: string, reviewCode: string | null): string | null
takeThreadId(href: string): { id: string | null; cleanHref: string }   // loader-lib.ts, same rules as takeReviewCode
state.openLink(id: string): Promise<void>
state.linked: Signal<string | null>
useReveal(cache): (id: string) => void   // scrolls to a pin's element or spot, reduced motion respected
LINK_WAIT_MS = 3000
```

- [ ] **Step 1: Failing unit tests.** `commentLink` keeps the state query and `#/` hash and adds `review` and `tack`; it replaces ones already there; non-http URLs give null. The loader strips `tack` like `review`, passes it as `data-tack-thread`, and leaves the address alone when it does not load the widget.
- [ ] **Step 2: Failing browser tests.** "Copy link" puts the link on the clipboard and says "Link copied"; opened in a fresh context it lands on the right state with the thread open and the pin in view, and the address is clean. A link to a resolved thread opens it in the Resolved list. A deleted one shows `DELETED_NOTICE`. An element that appears after 1 s is waited for; one that never appears opens the thread in the sidebar. A row under "Other states" or "Other pages" arrives with its thread open.
- [ ] **Step 3: Implement.** `openLink` fetches the thread before calling it deleted, since the list is capped. If the clipboard is refused, show the link in a selected read-only field. Sidebar links for other states and pages carry `tack`; the review code is added only for another origin, as today.
- [ ] **Step 4:** Run the files. Expected: PASS. Commit `feat(widget): copy a link to a comment`.

### Task 9: Step through comments, hide pins

**Files:** Create `order.ts`. Modify `keys.ts`, `state.ts`, `ui/App.tsx`, `ui/ThreadCard.tsx`, `ui/Launcher.tsx`, `ui/Keys.tsx`, `ui/styles.css`. Test: `test/order.test.ts`, `test/keys.test.ts`, `e2e/thread.spec.ts`, `e2e/mode.spec.ts`, `e2e/touch.spec.ts`.

**Interfaces (produces):** `stepFrom(points: { id; x; y }[], id: string, by: 1 | -1): string | null`; `state.pinsHidden: Signal<boolean>`; `state.togglePins(): void`; `shortcutAction` also returns `'pins'`.

- [ ] **Step 1: Failing unit tests.** Order is top to bottom, then left to right; both directions wrap; one point or an unknown id gives null. `Shift+C` gives `'pins'`, not in a text field, not with `data-tack-shortcut="off"`, not with Cmd, Ctrl or Alt; plain `c` still gives `'toggle'`.
- [ ] **Step 2: Failing browser tests.** Next goes down the page, scrolls to the pin and wraps; the arrows are absent with one comment, on resolved threads and in the docked sidebar view. `Shift+C` and the button hide pins and close a floating card; the toolbar dot still shows. Comment mode, a row click and a comment link bring pins back; so does a reload. The toolbar fits at 320 px.
- [ ] **Step 3: Implement.** Buttons: "Previous comment", "Next comment", "Hide pins" / "Show pins". Hidden pins are still tracked so the list keeps its statuses.
- [ ] **Step 4:** Run the files. Expected: PASS. Commit `feat(widget): step through comments and hide pins`.

### Task 10: Docs, full check, screenshots

- [ ] **Step 1:** Update `README.md`: links carry the review code, states are the query string, spots, moved limits ("Not on screen" wording), clicks inside an iframe do not close a thread, dragging does not scroll the page at the edges, a removed item in a list of alike items can still hand its pin to a neighbour.
- [ ] **Step 2:** Run `bun run lint && bun run typecheck && bun run test && bun run test:e2e`. Expected: all pass. Check `widget.js` gzip size against 45.6 kB and report it.
- [ ] **Step 3:** Update `e2e/shots.ts` for pins (all states), card, sidebar and toolbar in light, dark and phone, run `bun run --cwd packages/widget shots`, look at them, fix obvious flaws, and show them to Afnizar before polishing.
- [ ] **Step 4:** Commit `docs: pins, states and comment links`.
