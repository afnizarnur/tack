# Run your own Tack

Tack runs as one Cloudflare Worker with a D1 database. You need [Bun](https://bun.sh), [Git](https://git-scm.com) and a Cloudflare account; a free one is enough to start. A domain is optional. A Google Cloud account is only needed if you want people to sign in with Google.

## Set it up

```sh
bunx tackit
```

It downloads Tack into a `tack` folder, installs it and starts the setup. Keep the folder: it holds your settings, and you [update Tack](look-after.md#update) from it.

Setup asks where Tack should live, your name and a contact email. Your name and email appear on your Tack's privacy and terms pages, which anyone can open. It also asks [how reviewers comment](#how-reviewers-comment). Then it checks your Cloudflare login, lists what it will do, and asks before it changes anything:

1. Creates the database, or uses the one you have.
2. Saves your settings in `packages/api/wrangler.deploy.jsonc`. Git ignores this file, so keep your own copy.
3. Creates or updates the tables.
4. Builds Tack and deploys it.
5. Helps you turn on Google sign-in, if you chose that.
6. Makes a token for your assistant and prints the command that connects it. The token is shown once.

It ends with the address of [your admin page](look-after.md#your-admin-page), or with a link that opens it once.

To see the steps first, run `bunx tackit --dry-run`. It still downloads Tack, and changes nothing on Cloudflare.

**Without the command**, these steps do the same:

```sh
git clone https://github.com/afnizarnur/tack.git
cd tack
bun install
bun run setup
```

**The address.** A domain must already be on the same Cloudflare account. Without one, press Enter and Tack gets a free `workers.dev` address. If your account has never used `workers.dev`, Cloudflare asks you to choose a name during the deploy.

**If it stops halfway**, run `bun run setup` in the `tack` folder. It keeps your answers, the database and the sign-in settings, and asks before making another token.

Next, [add Tack to a prototype](setup.md). To let other people use your Tack for their own prototypes, [invite them](look-after.md#invite-people).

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

## After setup

[Look after your Tack](look-after.md) has your admin page, inviting people, updating and tokens.
