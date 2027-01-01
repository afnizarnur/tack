# Look after your Tack

This page is for the person who runs a Tack, after [setting it up](self-hosting.md). It has everything about your admin page, the people you invite, updates and tokens.

## Your admin page

There are two ways to open it:

- **With a link.** Ask your assistant for an admin link, or run `bun run admin-link --remote` in your Tack folder. The link works once, for 15 minutes. Keep it to yourself, because it opens the page for anyone who has it.
- **With Google**, if you set that up. Open `https://<your-tack-address>/admin` and sign in. It uses the redirect address you already gave Google, so there is nothing to add there.

The top says how many comments are open. **Your prototypes** lists each project in your own space with its open comments and when the last one came in. Open takes you to the prototype with its review link, and the copy icon copies that link. If a row has no buttons, Tack does not know a page it can link to. That happens before the first comment, and when the allowed address has a `*` in it. Ask your assistant to [save its address](setup.md#the-address-reviewers-start-on).

When a new version of Tack is out, a row at the top says so, with the command to [update](#update). It goes away once you have updated.

**People** lists the people you invited. Press Manage to see someone's prototypes, make a new token link, pause their space or end their token. Cancel link stops a link that is still waiting, at once. To invite someone, press Invite someone at the top. The link is shown once, so copy it before you leave the page. These do the same as the assistant's tools, see [Invite people](#invite-people).

**Who can open it.** Whoever has a link, and the owner of your Tack: the first person to sign in with the owner email, on a prototype or on the admin page. After that the Google account counts, not the email. People you invite cannot open it, and their assistants cannot make a link. The sign-in lasts 7 days and is separate from the one on your prototypes.

## Invite people

This part is for hosts, the people who run a Tack. Tokens made by `bun run setup` or `bun run token` have six more tools. People you invite do not see them. You can also do all of this without an assistant, on [your admin page](#your-admin-page).

| Tool | What it does |
| --- | --- |
| `create_admin_link` | Returns a link that opens [your admin page](#your-admin-page). It works once, for 15 minutes |
| `create_invite` | Takes a name and an email, and returns an invite link. The link is shown once and works for 7 days |
| `list_invites` | Lists invites as waiting, accepted, expired or revoked. It does not show the links. It also shows which spaces are paused |
| `create_token_link` | Returns a link that gives someone you invited a new token for the space they have |
| `pause_space` | Hides the comments in an invited space and stops posting there, or turns it back on |
| `revoke_invite` | Cancels a waiting invite, or ends the tokens of an accepted one |

```text
Make a Tack invite for Sam, sam@example.com, and give me the link.
```

**What the person sees.** The link opens a page that greets them by name. Opening it does not use it up, so a preview in a chat app does no harm. When they press "Accept invite", the page shows their token, the command that connects Claude Code and the message to paste. Then the link stops working.

**The token is shown once.** Reloading does not bring it back, and you cannot look it up. If someone loses theirs, ask for a new link with `create_token_link` and send it to them privately. The new token opens the same space, with its projects and comments. The old token stops working when they press the button on that page. If a token leaked, use `revoke_invite` first, which ends it at once, and then make the link.

**What they get.** A private space with up to 20 projects. If your Tack uses Google sign-in, the first person to sign in on a prototype of this Tack with the invited Google email becomes the owner of that space. An owner can delete any comment in it. Neither of you can reach the other's projects with your token. As the host you can still read everything in the database, see [Privacy and security](privacy-and-security.md#who-can-see-what).

**The email.** With Google sign-in it has to be their Google email. On a Tack where people type a name it only tells your invites apart. Nobody owns a space there, so the person you invite deletes comments through their assistant.

**What revoking does.** For an accepted invite, `revoke_invite` ends that space's tokens at once, so an assistant can no longer reach it. It does not delete anything. The prototypes keep showing comments, people can still post, and the owner stays the owner. To let their assistant back in, use `create_token_link`.

**What pausing does.** `pause_space` is for when comments have to stop too. People who open a review link in that space see the prototype without Tack, nobody can sign in or post, and its tokens are refused. An open page follows within a minute. Nothing is deleted. Turn it back on and everything returns, with the same review links and tokens.

## Update

In your Tack folder:

```sh
bun run update
```

It gets the newest Tack, updates the database, builds and deploys. It keeps your settings, comments and tokens, and asks nothing unless you have to log in to Cloudflare. What changed is in the [releases](https://github.com/afnizarnur/tack/releases).

- **If it stops halfway**, run it again. It also deploys when there is nothing new, so it finishes what an earlier run did not.
- **If you edited Tack's own files**, it stops and changes nothing. Keep a copy of your edits somewhere else first.
- **If it says there is no script called "update"**, your Tack is from before this command. Run `git pull` once, then try again.

To change a setting, such as the address or [how reviewers comment](self-hosting.md#how-reviewers-comment), run `bun run setup`.

To deploy by hand, run `bun run --cwd packages/api deploy`. It builds the site and the widget first and uses your `wrangler.deploy.jsonc`. It does not update the database, and it does not add new settings to that file, such as the job that sends comments to Slack. Do not run a bare `wrangler deploy`: it reads `wrangler.jsonc`, which is only for local work, and the widget it serves could be out of date.

## Tokens

The MCP endpoint at `/mcp` and the `/admin/...` routes, such as `/admin/projects`, need a bearer token. [Your admin page](#your-admin-page) at `/admin` does not use one, see above for how to open it. In `packages/api`:

```sh
bun run token create "Owner name" --remote
bun run token list --remote
bun run token revoke <id> --remote
```

These tokens act in your own space, and can invite people. The list marks the tokens of people you invited with `invited`, and `revoke` works on those too.

`--remote` acts on your deployed database. Without it, the script uses the local one. It prints which database it used. A new token is shown once, so copy it when it appears. Revoking an id with no active token exits with an error.
