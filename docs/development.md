# Development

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
