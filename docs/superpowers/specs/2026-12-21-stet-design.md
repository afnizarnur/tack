# Stet: comments on prototypes

"Stet" is the proofreader's mark for "let it stand". Chosen from a shortlist of Polka, Buoy and Stet.

## Intent

Teammates leave Figma-style comments directly on a deployed prototype. They click an element, write a note, and a pin stays there with their name and the time. The comments live in one shared store, and Claude can pull them through an MCP to act on the feedback.

It's built for design critique, not bug reports. Three things set it apart from the developer-made tools: a comment knows the design values of what it's on, it says what kind of feedback it is (including "keep this"), and resolving shows before and after.

The reason: feedback on coded prototypes is currently scattered across Slack and calls, and none of it is attached to the thing it's about. Existing tools each cover a part. Vercel comments only work on Vercel, and Agentation is single-person with no shared store.

## Goals

- Works on any host (Vercel, Cloudflare Pages, anything else) through one script tag.
- A teammate can comment within seconds of opening a link, with no login.
- Comments behave like Figma: pins, threads, resolve, a sidebar list.
- A comment carries the real design values and tokens of the element it's on.
- A comment says what kind of feedback it is, and praise counts as feedback.
- A resolved thread shows what changed, as before and after.
- An agent can list, read, reply to and resolve comments through an MCP, and gets those values and kinds with each comment.
- The structure can grow into real accounts and a dashboard without rework.

## Non-goals for v1

- Sign-in with Google or Slack
- Live cursors and comments appearing instantly for other viewers
- @mentions, notifications, Slack sync
- A web dashboard outside the prototype
- A timeline feed across the whole prototype
- Edit history for a comment's text
- Screenshots or any stored images (you ruled these out)
- Suggesting a change in place, by editing copy or nudging a value (proposed, not picked for v1)
- Picking between options with a tally (proposed, not picked for v1)
- Comments on hover states or animation moments, measuring between elements, comparing to a Figma frame, review rounds

## Anti-goals

- The widget must never break or restyle the prototype it sits on.
- A comment must never silently vanish because the page changed.
- Commenting must never require an account in v1.

## Approaches considered

- **Cloudflare Worker with its own API (picked).** One Worker serves the API, the widget script and the MCP. D1 holds the data. Picked because one API in front of everything is what lets it grow: keys, rate limits and later sign-in live in one place. The cost is that sign-in and live updates are built later by us.
- **Supabase.** Sign-in, live updates and storage come built in, and the widget talks to the database directly. Rejected because security would rest on database rules behind a public key on publicly embedded pages, and the MCP still needs its own server.
- **Hosted comments kit (Liveblocks, Velt).** The UI comes nearly free. Rejected for per-seat pricing, data in their store, React-first widgets and an awkward path to an MCP.

## What you decided

- Host-agnostic drop-in, team-first.
- Identity is a typed name now, real sign-in later.
- Resolved comments and thread history are kept and viewable.
- It follows Figma's comment model.
- Built on Cloudflare, approach 1.
- You build your own instead of adopting NeedBack or similar tools, with a designer's goals.
- Of the five designer features proposed, v1 keeps three: design values on a comment, feedback kinds, and before and after on resolve.
- Comments are reached through a review link (my recommendation, which you asked me to choose).

## The design (my calls unless listed above)

### Parts

- **Widget.** One script tag with a project key. Plain TypeScript with Preact inside a shadow DOM, so it needs nothing from the host page and its styles can't leak either way. It has its own neutral black and white look, not Umia DS, because it sits on any prototype.
- **API.** A Hono app on a Cloudflare Worker, with D1 through Drizzle. There is no file storage.
- **MCP.** A remote MCP server on the same Worker, so teammates can connect to it too.
- **Repo.** Its own repo, a small bun workspace with `widget`, `api` and `shared` packages.

### What a commenter sees

- After opening the review link once, a small floating button in a corner. Clicking it or pressing `C` turns comment mode on, and `Esc` turns it off.
- In comment mode, elements highlight on hover. Clicking one opens a composer. The first time, it asks for a name and saves it in the browser.
- A pin with the author's initial stays on the element. Clicking it opens the thread with replies, resolve and reopen.
- A sidebar lists every thread on the prototype, newest first, with search and two filters: show resolved, only mine. Threads on other pages link to that page.
- Resolved threads are hidden by default. With the filter on, their pins show faded.
- Unread dots mark threads with replies you haven't seen, tracked per browser.
- An edited comment shows "edited". A deleted comment is hidden but kept.

### Design values on a comment

- When a reviewer clicks an element, the composer shows a compact summary of what it is: type size, weight and line height, text and background colour, padding, gap and corner radius. Only the values that apply to that element are shown.
- Where a value comes from a CSS variable on the page, the token name is shown next to it, for example "padding 12px, `space-3`". Stet reads this from the page's own stylesheets, so it works with any token system and needs no setup.
- The values are saved with the thread as they were when the comment was made, and shown in the thread under the comment.
- Through the MCP they arrive as structured data, so "this feels tight" reaches the agent with the exact property, value and token.

### Kinds of feedback

- Each thread has one kind, chosen in the composer: copy, layout, visual, motion, question, or keep this. The default is none, so choosing is never required.
- "Keep this" marks something the reviewer likes. Its pin looks different from the others, and it has no resolve action because there's nothing to fix. It can be removed by its author.
- The sidebar can filter by kind, and the MCP returns the kind, so the agent can be told to handle only copy comments or to leave "keep this" elements alone.

### Before and after

- Stet stores no images. A picture of a page that keeps changing is out of date almost at once, and the pile of them only grows.
- What's saved with each thread is a small text record of the element at comment time: its text, its design values and a trimmed copy of its markup.
- The "after" is the live page. Whenever a thread is open, the widget compares the saved record with the element as it is now and lists what's different, for example "padding 12px → 16px" or the old and new wording.
- This needs no capture step. It's correct on every deploy, and it works the same whether a person or the agent resolved the thread.
- When a thread is resolved, the differences at that moment are saved with it, so the history still reads correctly after later changes. If the agent resolved it, they're saved the next time someone opens that page.

### How a pin stays put

- Each thread stores an anchor: a CSS selector for the element, a snippet of its text, and the click position as a percentage inside the element.
- On load, the widget finds the element by selector, then checks the text. If found, the pin sits at the stored position inside it and follows scroll and resize.
- The selector decides the match. The text is only a tie-breaker when several elements match, so live numbers don't break a pin.
- If the element isn't on the page right now (a closed dialog, another tab, a later step, or it was removed), the thread sits in a "Not on screen" group in the sidebar, described by its saved text and values. The widget keeps watching the page, and the pin appears as soon as the element does. Nothing is ever dropped.
- Threads belong to a project and a page path, not a full URL, so they appear on every deploy and preview URL of the same prototype.
- The page path is the pathname. The query string is ignored. The hash counts only when it's used for routing (it starts with `#/`).
- Single-page apps are handled by watching route changes.

### Screen sizes and themes

- A pin is tied to an element, not to a position, so it follows the element when the layout reflows at another width.
- Each thread records the width it was made at and shows it as a size label: phone, tablet or desktop. The sidebar can filter by size.
- If the element is hidden at the current width, the thread says so, for example "Made at phone size", and isn't treated as removed.
- Design values legitimately differ between sizes and between light and dark. So the before and after comparison only runs when the current size and theme match the ones recorded. Otherwise the thread says which size to open it at, and reports nothing as changed.
- Commenting works on a phone: tap to choose an element, no hover or keyboard needed, and the composer stays above the on-screen keyboard.

### Staying out of the prototype's way

- The widget never changes the prototype's own elements, not even by adding attributes. This keeps React and other frameworks from reporting mismatches.
- On the plain URL only a tiny loader runs. The full widget is fetched only when a review code is present, so a prototype in production pays almost nothing for it.
- The widget draws in the browser's top layer. That keeps it above everything, and it stays usable when the prototype has a modal open that blocks the rest of the page.
- The `C` shortcut is ignored while someone is typing in a field, and can be turned off with an attribute on the script tag if the prototype uses that key.
- Comment mode can be switched on by keyboard while a dialog or menu is open, so those can be commented on.
- Pins follow elements inside scrolling areas and stay put on fixed or sticky ones.
- Several pins on one element collapse into a single pin with a count.

### Harder anchors

- **Repeated elements** such as cards in a list: the anchor prefers a stable `id` or `data-` attribute on the element or a near parent, then falls back to position in the list plus the element's text.
- **Large containers:** when someone clicks a big area, the pin sits at the clicked point inside it, and the saved markup is cut to the size cap.
- **Canvas, video and embedded frames:** Stet can't see inside them. The pin sits on the frame at the clicked point, with no design values.
- **Token names:** they're found only when the value comes from a CSS variable in a stylesheet the page is allowed to read. Otherwise the plain value is shown without a name.

### Private content

- The saved copy of an element never includes what's typed into fields, and password fields are skipped entirely.
- Any part of a prototype can be excluded from saved records with a `data-stet-ignore` attribute. Useful when a prototype shows real data.

### What each thread records

- Page path and full URL, viewport size, light or dark theme, browser
- Opening a thread from the sidebar goes to the exact URL it was made on, including any query string
- The anchor described above
- Deploy version: an optional attribute on the script tag, falling back to the hostname
- The element's text and a trimmed copy of its markup, capped at a few kilobytes
- Status, who resolved it, when, and in which deploy version

### Data

- `workspaces`: one default row for now. Projects and tokens point to it, so separate teams later need no migration.
- `projects`: workspace, name, public key, review code, allowed origins
- `tokens`: workspace, owner name, hashed value
- `authors`: display name, device id, and an empty user id slot for sign-in later
- `threads`: project, page path, anchor, context, kind, the element record at creation (text, design values, trimmed markup), the differences saved at resolve, status, resolve details
- `comments`: thread, author, body, edited and deleted timestamps
- `events`: one row per created, replied, resolved, reopened, edited, deleted, with actor and time. This is the thread history.

### Security

- The project key in the snippet is public by nature. It identifies the project; it isn't a secret.
- **Review link.** On the plain URL the widget loads nothing visible. You share a link ending in `?review=<code>`. Opening it once saves the code in that browser, removes it from the address bar, and turns comments on for that prototype from then on.
- Every read and write to the API needs the review code, so the public project key alone shows nothing.
- The code can be replaced through `update_project`, which cuts off everyone holding the old link.
- Writes are limited by an allowed-origins list per project and rate limits per device and IP. Origins accept wildcards such as `myproto-*.vercel.app` so preview deploys work, and localhost is included by default.
- One team on one deployment for v1. Any token can manage every project.
- The MCP uses personal bearer tokens, stored hashed. A small admin script in the repo creates and revokes them, since there's no dashboard. This suits Claude Code. Connecting from claude.ai needs OAuth, which is left for later.
- Comments written through the MCP are attributed, for example "Claude, for Afnizar".
- Anyone can resolve or reopen a thread, as in Figma. Only the browser that wrote a comment can edit or delete it. A token holder can delete any comment through the MCP.

### MCP tools

- `list_projects`, `create_project` (returns the snippet to paste and the review link to share), `update_project` (name, allowed origins, new key, new review code)
- `list_threads` by project or URL, filtered by status, page and kind
- `get_thread` with comments, context, the element record, what has changed since, and history
- `reply`, `resolve`, `reopen`, `delete_comment`

### Updates

- The widget refetches when the tab regains focus and every 30 seconds while open. Live updates can come later through Durable Objects without changing the data model.

### Testing

- API: Vitest on the Workers test pool, covering keys, review codes, origins, rate limits and the thread lifecycle.
- Widget: Playwright against a fixture page, covering placing a pin, reload, a moved element, a removed element, a route change, design values with and without tokens, choosing a kind, a "keep this" pin, and the before and after comparison for a changed value, changed wording and a removed element. Also: a comment made at phone width viewed at desktop width, commenting by touch, commenting inside an open modal, a repeated list item, and a field whose typed value must not be saved.

## Edge cases left out on purpose

- **Hover-only states and moments in an animation.** They can't be held still to click on. Comment on the element and describe the state.
- **Prototype state that isn't in the URL** (step 3 of a flow, a selected tab, signed in or not). Stet doesn't restore it. The thread waits in "Not on screen" until someone gets the page into that state.
- **Options switched by query string.** The page path ignores the query, so a comment made on one option also lists on the others, where it shows as not on screen. The thread's link opens the right one.
- **Two people acting at once.** Comments only ever add, so nothing is lost. If two people resolve and reopen at the same moment, the last one wins and both show in the history.
- **Same name on two devices, or cleared browser storage.** They count as two authors, and edit rights on old comments are lost. Real sign-in fixes this later.
- **A leaked review link.** Replace the code. Rate limits cap the damage in the meantime.
- **Prototypes with a strict content security policy.** They'd need to allow the Stet address. Rare for prototypes, so it's documented and not worked around.
- **Elements inside another component's closed shadow DOM, page zoom, right-to-left layouts.** Not handled.

## Left to the builder

- The exact selector strategy and how fuzzy the text check is
- How the element's markup is trimmed and capped
- Rate limit numbers
- Widget visual details within the neutral look

## Deployment

- Your personal Cloudflare account, where the CLI is already logged in with Workers and D1 available.
- It starts on a free `workers.dev` address. A custom domain can come later.
