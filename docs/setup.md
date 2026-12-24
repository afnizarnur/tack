# Setup

## Set up a project

Create a project through the MCP (`create_project`) with the origins the prototype is served from. The response includes the widget key, the review code and the script snippet.

- Add one classic script tag: `<script src="https://<your-tack-address>/loader.js" data-tack-key="…" defer></script>`. Put it early in `<head>`. It must not be `type="module"`. In Next.js use `next/script` or a plain tag in the root layout.
- Optional attributes: `data-tack-version` (shown as the deploy a comment was made on; nothing is recorded if you leave it out) and `data-tack-shortcut="off"` (keeps `C` and `Shift+C` for your prototype; Escape still leaves comment mode). Themes have their own attributes, see [Themes](themes.md).
- Add every address the prototype is served from to the project's allowed origins, with wildcards for previews such as `https://myproto-*.vercel.app`. Localhost is always allowed. On an address that is not listed, people can read comments but cannot post, and the widget says so.
- Pages opened from `file://` cannot save comments.
- A page with a Content Security Policy must allow the Tack address in `script-src` and `connect-src`. Pages that enforce Trusted Types are not supported.
- If the prototype runs inside an iframe, the review link must be the iframe's own URL.

The review link is the prototype's address with `?review=<review code>` added.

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
