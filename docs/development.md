# Development

## Packages

- `packages/widget`: the browser widget. `loader.js` is the small script the prototype includes; it loads `widget.js` (Preact, inside one shadow root on a `<tack-root>` element) only when a review code is present.
- `packages/api`: a Cloudflare Worker (Hono, Drizzle, D1) that serves the built widget files, the public `/v1` routes the widget calls, an `/mcp` endpoint for the assistant, the `/privacy` and `/invite` pages, the host's page at `/admin`, and scripts to set up, deploy and manage tokens.
- `packages/tokens`: Tack's design tokens, one JSON file per theme, built into CSS with [Terrazzo](https://terrazzo.app/).
- `packages/shared`: the Zod schemas and types shared by the API and the widget, plus origin matching, review link, page path and viewport size helpers.

## Install and test

```sh
bun install
bun run typecheck
bun run lint
bun run test
bun run build
bun run test:e2e
```

`bun run test` runs the shared tests with `bun test`, the API tests with Vitest inside the Workers runtime, and the widget unit tests with Vitest and happy-dom. `bun run build` builds `loader.js`, `widget.js` and the docs pages into `packages/widget/dist`. `bun run test:e2e` runs the widget's Playwright tests against two local Workers, a fake Google and a fixture server; ports 8787, 8788, 4180 and 4173 must be free. The first time, get the browsers with `bunx playwright install chromium firefox webkit` in `packages/widget`.

To run Tack on your own computer, see [Local work](self-hosting.md#local-work).

## Docs

The files in `docs/` are the only source. `packages/widget/scripts/docs.ts` runs at the end of the build and turns the public ones into:

- a page at `/docs` for `start.md`, and at `/docs/<name>` for the others
- a copy at `/docs/<name>.md`, for assistants
- `/llms.txt`, a list of the copies

To add a page, write `docs/<name>.md` with one `# Title` at the top, and add its name and a one-line summary to `PAGES` in `packages/widget/scripts/docs-lib.ts`. The order there is the order in the menu. A file that is not in the list is not published, and links to it go to GitHub.

Link to other files with relative paths, as on GitHub. The build stops when a link points to a missing file or heading, or when a page has HTML or an image, which the pages do not support. The look is in `packages/widget/public/docs.css`, and the copy buttons in `docs.js` next to it.

The Themes page also gets a theme picker, from `packages/widget/scripts/theme-picker.ts`. Its sample is `theme-sample.html` in `packages/widget/public`, a page of its own in a frame, with its own rule in `_headers`. The names come from the list in `docs/themes.md`, and the build stops when that list does not match the themes the widget knows.

To see the pages, run `bun run build`, then `bunx wrangler dev` in `packages/api`, and open `http://localhost:8787/docs`.
