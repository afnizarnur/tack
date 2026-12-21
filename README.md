# Stet

Stet collects feedback on prototypes. Reviewers leave comments pinned to elements on a page, and an AI assistant reads those threads through an MCP server, makes the fix, and marks the thread resolved. This repository holds the backend; the widget that reviewers use in the browser is not built yet.

## Packages

- `packages/shared`: the Zod schemas and types shared by the API and the widget, plus origin matching, page path and viewport size helpers.
- `packages/api`: a Cloudflare Worker (Hono, Drizzle, D1) with the public `/v1` routes the widget calls, an `/mcp` endpoint for the assistant, and a token script for managing access.

## Install and test

```sh
bun install
bun run test
bun run lint
```

`bun run test` runs the shared tests with `bun test` and the API tests with Vitest inside the Workers runtime. To typecheck the API and its scripts, run `bun run typecheck` in `packages/api`.

## Deploy

All commands run in `packages/api`.

1. Create the database with `bunx wrangler d1 create stet`.
2. Copy the `database_id` it prints into `wrangler.jsonc`.
3. Apply the migrations with `bunx wrangler d1 migrations apply stet --remote`.
4. Deploy with `bunx wrangler deploy`.

For local work, `bunx wrangler d1 migrations apply stet --local` prepares the local database and `bunx wrangler dev` serves the Worker.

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
claude mcp add --transport http stet https://<address>/mcp --header "Authorization: Bearer <token>"
```

Use the address of your deployed Worker and a token from the script. The assistant can then create projects, list and read threads, reply, resolve, reopen and delete.

## Add Stet to a prototype

Create a project through the MCP (`create_project`) with the origins the prototype is served from. The response includes the widget key, the review code and a script snippet:

```html
<script src="https://<address>/loader.js" data-stet-key="<project key>" defer></script>
```

Reviewers need the review code to take part; it is sent as the `X-Stet-Review` header on every `/v1` call. The widget and `loader.js` are not built yet, so for now the `/v1` routes can only be called directly.
