# Run your own Tack

Tack runs as one Cloudflare Worker with a D1 database. You need [Bun](https://bun.sh) and a Cloudflare account; a free one is enough to start. A domain is optional. A Google Cloud account is only needed if you want people to sign in with Google.

## Set it up

```sh
git clone https://github.com/afnizarnur/tack.git
cd tack
bun install
bun run setup
```

It asks where Tack should live, your name and a contact email. Your name and email appear on your Tack's privacy and terms pages, which anyone can open. It also asks [how reviewers comment](#how-reviewers-comment). Then it checks your Cloudflare login, lists what it will do, and asks before it changes anything:

1. Creates the database, or uses the one you have.
2. Saves your settings in `packages/api/wrangler.deploy.jsonc`. Git ignores this file, so keep your own copy.
3. Creates or updates the tables.
4. Builds Tack and deploys it.
5. Helps you turn on Google sign-in, if you chose that.
6. Makes a token for your assistant and prints the command that connects it. The token is shown once.

It ends with the address of [your admin page](#your-admin-page), or with a link that opens it once.

To see the steps without changing anything, run `bun run setup --dry-run`.

**The address.** A domain must already be on the same Cloudflare account. Without one, press Enter and Tack gets a free `workers.dev` address. If your account has never used `workers.dev`, Cloudflare asks you to choose a name during the deploy.

**If it stops halfway**, run it again. It keeps your answers, the database and the sign-in settings, and asks before making another token.

Next, [add Tack to a prototype](setup.md). To let other people use your Tack for their own prototypes, [invite them](assistant.md#invite-people).

## How reviewers comment

Anyone with the review link can read. To post, react, resolve and move pins, people do one of these two things. You choose for your whole Tack, including the spaces of people you invite.

| | With just a name | With Google sign-in |
| --- | --- | --- |
| What you set up | Nothing | A client in Google Cloud |
| Who people are | Whatever they type. Nobody checks it | Their Google name, email and photo |
| Where they are known | In one browser, for each project | In every browser where they sign in |
| Unwanted comments | Your assistant deletes them. A new review code shuts people out | The same, and an owner can delete comments on the prototype |
| Your admin page | Opens with a link that works once | Opens with your Google account or a link |

Names suit a link you share with people you know. Use Google sign-in when it matters who wrote something, or when the link may travel.

**To switch**, run `bun run setup` again and choose the other one. From names to Google, earlier comments keep the typed name with the label "Guest". Those people sign in to go on, and can no longer edit what they wrote as a guest. From Google to names, people who are signed in stay signed in until that ends, and their names, emails and comments stay in your database.

A Tack from before this choice uses Google sign-in. If you had skipped Google, nobody can comment until you choose.

## Google sign-in

Skip this if reviewers comment with just a name. Each Tack needs its own Google client, because Google ties one to a fixed address. If you change the address later, change it in Google too.

1. In [Google Cloud](https://console.cloud.google.com), create a project, then open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and press Get started. Choose the External audience.
2. Under Clients, create a Web application. Leave the JavaScript origins empty and add this redirect address: `https://<your-tack-address>/auth/google/callback`. For local work, also add `http://localhost:8787/auth/google/callback`.
3. Under Branding, add your home page `https://<your-tack-address>` privacy page `https://<your-tack-address>/privacy` and terms `https://<your-tack-address>/terms`.
4. Under Audience, publish the app. While it is in testing, only the test users you list can sign in. Tack asks only for name, email and photo.
5. Give setup the client ID, the client secret and the owner email. They are saved as Worker secrets and not in any file.

The owner email is used once: the first person to sign in with that Google email becomes the owner. After that, changing it does nothing.

## Your admin page

There are two ways to open it:

- **With a link.** Ask your assistant for an admin link, or run `bun run admin-link --remote` in your Tack folder. The link works once, for 15 minutes. Keep it to yourself, because it opens the page for anyone who has it.
- **With Google**, if you set that up. Open `https://<your-tack-address>/admin` and sign in. It uses the redirect address you already gave Google, so there is nothing to add there.

The top says how many comments are open. **Your prototypes** lists each project in your own space with its open comments and when the last one came in. Open takes you to the prototype with its review link, and the copy icon copies that link. If a row has no buttons, Tack does not know a page it can link to. That happens before the first comment, and when the allowed address has a `*` in it. Ask your assistant to [save its address](setup.md#the-address-reviewers-start-on).

**People** lists the people you invited. Press Manage to see someone's prototypes, make a new token link, pause their space or end their token. Cancel link stops a link that is still waiting, at once. To invite someone, press Invite someone at the top. The link is shown once, so copy it before you leave the page. These do the same as the assistant's tools, see [Invite people](assistant.md#invite-people).

**Who can open it.** Whoever has a link, and the owner of your Tack: the first person to sign in with the owner email, on a prototype or on this page. After that the Google account counts, not the email. People you invite cannot open it, and their assistants cannot make a link. The sign-in lasts 7 days and is separate from the one on your prototypes.

## Update

```sh
git pull
bun install
bun run setup
```

The database has to be updated before the new version is deployed, because the new version expects the new tables. `bun run setup` does both in that order.

To deploy again without the questions, run `bun run --cwd packages/api deploy`. It builds the site and the widget first and uses your `wrangler.deploy.jsonc`. It does not update the database, so after `git pull` do step 3 of [Do it by hand](#do-it-by-hand) before it. Do not run a bare `wrangler deploy`: it reads `wrangler.jsonc`, which is only for local work, and the widget it serves could be out of date.

## Tokens

The MCP endpoint at `/mcp` and the `/admin/...` routes, such as `/admin/projects`, need a bearer token. [Your admin page](#your-admin-page) at `/admin` does not use one, see above for how to open it. In `packages/api`:

```sh
bun run token create "Owner name" --remote
bun run token list --remote
bun run token revoke <id> --remote
```

These tokens act in your own space, and can invite people. The list marks the tokens of people you invited with `invited`, and `revoke` works on those too.

`--remote` acts on your deployed database. Without it, the script uses the local one. It prints which database it used. A new token is shown once, so copy it when it appears. Revoking an id with no active token exits with an error.

## Do it by hand

Setup needs a terminal it can ask questions in. These are the same steps without it. Run them in `packages/api`.

1. Log in with `bunx wrangler login`, then create the database with `bunx wrangler d1 create tack`. If Wrangler offers to add it to your configuration, say no.
2. Copy `wrangler.jsonc` to `wrangler.deploy.jsonc`. In the copy:
   - set `name` to `tack` and `database_id` to the id from step 1
   - for a domain, add `"routes": [{ "pattern": "tack.example.com", "custom_domain": true }]`; without one, set `workers_dev` to `true`
   - add `"vars": { "HOST_NAME": "Your name", "CONTACT_EMAIL": "you@example.com", "REVIEWERS": "guests" }`, or `"google"` for Google sign-in
   - if other Workers in your account use rate limits, give the three `namespace_id` values numbers that are not taken
3. Create the tables: `bunx wrangler d1 migrations apply DB --remote -c wrangler.deploy.jsonc`
4. Deploy: `bun run deploy`
5. Only for Google sign-in: follow the steps above, then save the three settings. Each command asks for the value:

   ```sh
   bunx wrangler secret put GOOGLE_CLIENT_ID -c wrangler.deploy.jsonc
   bunx wrangler secret put GOOGLE_CLIENT_SECRET -c wrangler.deploy.jsonc
   bunx wrangler secret put OWNER_EMAIL -c wrangler.deploy.jsonc
   ```

6. Make a token: `bun run token create "Your name" --remote`
7. Open your admin page with `bun run admin-link --remote`

## Local work

In `packages/api`, `bunx wrangler d1 migrations apply tack --local` prepares the local database and `bunx wrangler dev` serves the Worker. Build the widget first with `bun run build` from the repository root.

Settings for local work go in `packages/api/.dev.vars`, which git ignores: `REVIEWERS=guests` to comment with just a name, or `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OWNER_EMAIL` for Google sign-in. With neither, comments can be read but nobody can post, and `/auth/google/start` names what is missing. `bun run admin-link` without `--remote` prints a link to the local admin page. `HOST_NAME` and `CONTACT_EMAIL` fill in the privacy page; without them it says that you have not added your details yet.
