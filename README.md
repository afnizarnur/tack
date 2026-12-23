# Tack

Tack collects feedback on prototypes. Reviewers leave comments pinned to elements on a page, and an AI assistant reads those threads through an MCP server, makes the fix, and marks the thread resolved. This repository holds the widget that runs on the prototype and the backend it talks to.

## Packages

- `packages/widget`: the browser widget. `loader.js` is the small script the prototype includes; it loads `widget.js` (Preact, inside one shadow root on a `<tack-root>` element) only when a review code is present.
- `packages/api`: a Cloudflare Worker (Hono, Drizzle, D1) that serves the built widget files, the public `/v1` routes the widget calls, an `/mcp` endpoint for the assistant, and a token script for managing access.
- `packages/tokens`: Tack's design tokens, one JSON file per theme, built into CSS with [Terrazzo](https://terrazzo.app/).
- `packages/shared`: the Zod schemas and types shared by the API and the widget, plus origin matching, page path and viewport size helpers.

## Install and test

```sh
bun install
bun run typecheck
bun run lint
bun run test
bun run build
bun run test:e2e
```

`bun run test` runs the shared tests with `bun test`, the API tests with Vitest inside the Workers runtime, and the widget unit tests with Vitest and happy-dom. `bun run build` builds `loader.js` and `widget.js` into `packages/widget/dist`. `bun run test:e2e` runs the widget's Playwright tests against a local Worker and a fixture server; ports 8787 and 4173 must be free.

## Set up a project

Create a project through the MCP (`create_project`) with the origins the prototype is served from. The response includes the widget key, the review code and the script snippet.

- Add one classic script tag: `<script src="https://<your-tack-address>/loader.js" data-tack-key="…" defer></script>`. Put it early in `<head>`. It must not be `type="module"`. In Next.js use `next/script` or a plain tag in the root layout.
- Optional attributes: `data-tack-version` (shown as the deploy a comment was made on; nothing is recorded if you leave it out) and `data-tack-shortcut="off"` (keeps `C` and `Shift+C` for your prototype; Escape still leaves comment mode). Themes have their own attributes, see [Themes](#themes).
- Add every address the prototype is served from to the project's allowed origins, with wildcards for previews such as `https://myproto-*.vercel.app`. Localhost is always allowed. On an address that is not listed, people can read comments but cannot post, and the widget says so.
- Pages opened from `file://` cannot save comments.
- A page with a Content Security Policy must allow the Tack address in `script-src` and `connect-src`. Pages that enforce Trusted Types are not supported.
- If the prototype runs inside an iframe, the review link must be the iframe's own URL.

The review link is the prototype's address with `?review=<review code>` added.

## Themes

Add a theme to the script tag. Everyone who opens the prototype sees it.

```html
<script src="https://<your-tack-address>/loader.js" data-tack-key="…" data-tack-theme="paper" defer></script>
```

- Light: `ink` (the default, also dark), `paper`, `linen`, `oracle`, `office`, `iris`, `clover`, `aubergine`, `tomato`, `frost`, `bubblegum`, `taxi`, `arcade`
- Dark: `console`, `midnight`, `darkroom`, `nebula`, `lantern`, `ember`, `tide`, `sunset`

`ink` follows the system's light or dark setting. `data-tack-mode="light"` or `"dark"` locks it. Every other theme always looks the same.

Each theme picks five styles. Set one yourself to override it:

| Attribute | Options |
| --- | --- |
| `data-tack-pin` | `teardrop`, `speech`, `tag`, `tile` |
| `data-tack-avatar` | `round`, `square` |
| `data-tack-sidebar` | `floating`, `docked` (full height, on windows of 1100 px and wider) |
| `data-tack-rows` | `plain`, `ruled`, `cards` |
| `data-tack-motion` | `calm`, `crisp`, `springy` |

A name Tack does not know falls back to the default, with a warning in the console.

### Make your own

Start from the closest theme and change its tokens in your page's CSS:

```css
tack-root {
  --tack-surface: #ffffff;
  --tack-accent: #0a7a50;
  --tack-accent-hover: #086040;
  --tack-radius-md: 4px;
}
```

- Start from a theme other than `ink`, or lock `ink` with `data-tack-mode`. Otherwise your light colours can meet its dark ones. `ink` also keeps its own hover, switch and tooltip colours, so for a dark look start from a dark theme.
- Check the contrast yourself. Tack only checks its own themes.
- Only the tokens below are safe to use. Others can change at any time.

| For | Tokens |
| --- | --- |
| Surfaces | `--tack-surface`, `--tack-surface-2` (fields), `--tack-raised` (menus), `--tack-card-fill` (a colour or gradient), `--tack-panel` (behind comments, on gradient themes), `--tack-backdrop` (a CSS filter, for see-through cards) |
| Lines | `--tack-line`, `--tack-edge`, `--tack-edge-width` |
| Text | `--tack-text-1`, `--tack-text-2`, `--tack-text-3`, `--tack-danger` |
| Buttons | `--tack-accent`, `--tack-accent-text`, `--tack-accent-hover`, `--tack-accent-edge` (a shadow) |
| Toolbar | `--tack-tool`, `--tack-tool-text`, `--tack-tool-text-1`, `--tack-tool-on`, `--tack-tool-on-text`, `--tack-tool-shadow` |
| Signals | `--tack-unread`, `--tack-ring-open`, `--tack-focus` |
| Type | `--tack-font`, `--tack-font-body`, `--tack-font-title`, `--tack-font-meta`, `--tack-body-size`, `--tack-weight-medium` |
| Corners | `--tack-radius-sm`, `--tack-radius-md`, `--tack-radius-lg`, `--tack-radius-pop` (menus), `--tack-radius-round` (toolbar and chips) |
| Shadows | `--tack-shadow-card`, `--tack-shadow-menu` |
| People, N is 0 to 7 | `--tack-pin-N`, `--tack-pin-text-N`, `--tack-person-N`, `--tack-person-text-N` |

### Add a theme to Tack

1. Add `packages/tokens/tokens/themes/<name>.json` with the same tokens as the others, and list it in `tack.resolver.json`. A dark theme also includes `dark.json`, and is named in `DARK` in `terrazzo.config.ts`.
2. Add its five styles to `THEMES` in `packages/widget/src/theme.ts`.
3. Run `bun run --cwd packages/tokens build`, then the tests. They check contrast.
4. Look at it with `bun run --cwd packages/widget shots:themes -g <name>`.

## Set up Google sign-in

People sign in with Google to post, react, resolve and move pins. Reading only needs the review link. Each Tack needs its own Google client, because Google ties one to a fixed address.

1. In [Google Cloud](https://console.cloud.google.com), create a project, then open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and press Get started. Choose the External audience.
2. Under Clients, create a Web application. Leave the JavaScript origins empty and add this redirect address: `https://<your-tack-address>/auth/google/callback`. For local work, also add `http://localhost:8787/auth/google/callback`.
3. Under Branding, add your home page `https://<your-tack-address>` and privacy page `https://<your-tack-address>/privacy`. Both live in `packages/widget/public`. The privacy page names the person running this Tack and a contact email, so put in your own before you deploy.
4. Under Audience, publish the app. While it is in testing, only the test users you list can sign in. Tack asks only for name, email and photo.
5. In `packages/api`, save the three settings as Worker secrets. Each command asks for the value:

```sh
bunx wrangler secret put GOOGLE_CLIENT_ID
bunx wrangler secret put GOOGLE_CLIENT_SECRET
bunx wrangler secret put OWNER_EMAIL
```

`OWNER_EMAIL` is used once: the first person to sign in with that Google email becomes the owner. After that, changing it does nothing.

For local work, put the same three names in `packages/api/.dev.vars`, which git ignores. If the Google settings are missing, comments can be read but nobody can sign in, and `/auth/google/start` names what is missing.

## Deploy

1. In `packages/api`, create the database with `bunx wrangler d1 create tack`.
2. Copy the `database_id` it prints into `packages/api/wrangler.jsonc`.
3. In `packages/api`, apply the migrations with `bunx wrangler d1 migrations apply tack --remote`.
4. From the repository root, deploy with `bun run --cwd packages/api deploy`. It builds the widget first. Do not run a bare `wrangler deploy`: the Worker serves the widget from `packages/widget/dist`, which would then be stale or missing.

For local work, `bunx wrangler d1 migrations apply tack --local` prepares the local database and `bunx wrangler dev` serves the Worker.

## For reviewers

- Open the review link once. The code is saved in that browser for that address and removed from the address bar.
- Anyone with the link can read. To post, reply, react, resolve or move a pin, choose "Continue with Google". You can write first; your text is kept while you sign in, and nothing is sent until you press Post.
- Each address and each project asks you to sign in once. A sign-in ends after 30 days without use. On a new preview URL you need the review link again, and everything shows as unread. Use a stable branch URL when you can.
- Your name and photo come from Google and update when you sign in. Comments you made in this browser before sign-in existed become yours when you sign in there.
- A row under "Other pages" that shows another host opens that host with the review code attached.
- A state of the prototype is its query string, such as `?state=empty`. A comment shows only on the state it was left on; the others are listed under "Other states". The order of the parameters, `utm_*` and Tack's own parameters do not count.
- Drag a pin to move it, or choose "Place on page" in the thread's menu. Anyone signed in can move any pin. A pin follows the element it was dropped on. If that element is gone it stays at its last spot, faded.
- "Copy link" in the thread's menu gives a link that opens that thread. It contains the review code, so it gives access to every comment in the project.
- `Shift+C` hides and shows the pins.
- Press `C` or the toolbar button, click an element, write, and post.
- Only you can edit your comment. You or an owner can delete it.

## Privacy

- A comment stores: the page address including its query string (a hash is kept only when it is used for routing, such as `#/settings`), the window size, light or dark, the browser's user agent, who wrote it, the element's visible text (up to 500 characters) and a trimmed copy of its markup.
- For each person who signs in, Tack stores their Google name, email, the link to their photo and Google's id for them. Google's access keys are not kept. Everyone with the review link can see names and photos. Only an owner can see emails.
- Photos load from Google's servers in each reviewer's browser.
- Typed field values and password fields are never stored.
- The kept attributes are `id`, `class`, `role`, `type`, `name`, `for`, `placeholder`, `alt`, `title`, `aria-label`, `href` and `src` (address and path only), `disabled`, `open`, `lang`, `dir`, and the test and id data attributes (`data-testid`, `data-test`, `data-cy`, `data-qa`, `data-id`, `data-tack-id`).
- Put `data-tack-ignore` on any part that shows real data, including text your app renders from what someone typed. Tack then stores no text, markup or ids from it, only its position in the page.
- Do not open a review link on a URL that carries a token in its query string.

## Security

- The project key is public. The review code is a shared, low-secrecy password.
- The code and your sign-in are kept in the prototype's own `localStorage`, so any script on the prototype can read them. With them, that script can read every comment in the project and act as you, in that project. It cannot reach your Google account.
- Prototypes under one address, such as `example.com/a/` and `example.com/b/`, share this storage. A script on one can use the sign-ins of the others, and an owner's sign-in can also delete comments and look up emails. Only put prototypes you trust on a shared address, and give others their own subdomain.
- A wildcard address such as `https://myproto-*.vercel.app` also matches names strangers can register. Use exact addresses where you can.
- Signing out, or 30 days without use, ends the sign-in on the server too. If you sign out while offline, it only ends in that browser until the 30 days pass.
- A Google account stops simple bots. A real person can still post spam. The API can block a person (`/v1/blocks`, owners only), but the widget has no buttons for it yet. Replacing the review code shuts out everyone who does not get the new link.
- Analytics that record the first page URL may record the code.
- If a link leaks, replace the code with `update_project`. Everyone's widget then disappears on its next sync, losing any unsent text, until they get the new link.

## Known limits

- Pages that send `Cross-Origin-Opener-Policy: same-origin` cannot receive the sign-in from its window.
- Sign-in needs `https`, or localhost.
- Google refuses to sign people in inside some apps' built-in browsers. Open the review link in a normal browser.
- A page whose Content Security Policy blocks images from `lh3.googleusercontent.com` shows initials instead of photos.
- Pins follow elements by a CSS path unless the element has an `id`, `data-testid`, `data-id` or `data-tack-id`. After a layout change a pin can fade at its last spot or move onto a neighbouring element, for example when one of several similar items is removed. Add `data-tack-id` to things that matter.
- State that is not in the URL cannot be told apart from a removed element, so those pins stay on screen, faded. Comments from before pins had a saved spot wait in "Not on screen" until their element is seen once.
- A saved spot is a place on the page. In a page that scrolls inside its own container, a faded pin does not scroll with the content.
- Clicks inside an iframe do not close an open thread, and dragging a pin to the edge does not scroll the page.
- Tack cannot see inside iframes, canvas, video or another component's closed shadow root. A comment on a web component is pinned to the component.
- Dialogs inside a page's shadow root are not detected.
- Inside an open modal the widget's element is placed in the dialog, where page code can see it (`:last-child`, child counts).
- Focus traps registered on `window` before Tack loads, and libraries that block `mousedown` outside their dialog, can block the widget.
- A `document` listener added after Tack mounts, and window listeners, do not see `focusout` when a dialog field loses focus to Tack.
- Clicking to comment closes a `popover="auto"`; the comment still lands.
- Retrying after a save that timed out can post a duplicate.
- Touch: pinch zoom is not handled, inner scrollers do not scroll by finger in comment mode, an 8 px ring around a pin takes taps, and the iOS keyboard is untested on a real device.
- Field borders are below 3:1 contrast.
- In Firefox, Tab from the last Tack button returns to the open card instead of moving on to the page.
- Tack's default look follows the system light or dark setting, not the prototype's. Lock it with `data-tack-mode`, see [Themes](#themes).
- Two rounded themes, Arcade and Bubblegum, use a rounded font only on computers that have one.
- Right-to-left layouts are not mirrored (comment text itself follows its own direction).
- Hover-only states cannot be commented on.
- With the mouse wheel over the picker in comment mode, the page scrolls as usual, but an inner scrolling panel under the pointer does not.
- A typed letter `c` on a focused non-text control of the prototype, such as a custom select, toggles comment mode; use `data-tack-shortcut="off"` if that gets in the way.
- Design values, feedback kinds and before and after comparison are not built yet.

## Tokens

The MCP endpoint and the `/admin` routes need a bearer token. Create, list and revoke tokens with the script in `packages/api`:

```sh
bun run token create "Owner name"
bun run token list
bun run token revoke <id>
```

The script uses the local database by default. Add `--remote` to act on the deployed database. It prints which database it used. A new token is shown once, so copy it when it appears. Revoking an id with no active token exits with an error.

## Connect the MCP in Claude Code

```sh
claude mcp add --transport http tack https://<address>/mcp --header "Authorization: Bearer <token>"
```

Use the address of your deployed Worker and a token from the script. The assistant can then create and update projects, list and read threads, reply, react, resolve, reopen and delete.

## Agent

- Deleting the last comment of a thread deletes the thread, through the widget and the MCP alike.
- The MCP has a `react` tool.
