# Work with your assistant

Your assistant reaches Tack through an MCP server, at `/mcp` on the Tack's address. It can only reach the projects in your own space.

## Connect

In Claude Code:

```sh
claude mcp add --transport http tack https://<your-tack-address>/mcp --header "Authorization: Bearer <token>"
```

This connects it in the folder you run it in. Add `--scope user` after `add` to connect it in every folder. Run `claude mcp list` to check it.

Another assistant works if it can connect to an MCP server over HTTP and send an `Authorization` header. Tack does not offer OAuth.

## Things to ask

```text
Read the open Tack comments on this project. Group them, and tell me what you would change before you change anything.
```

```text
Fix the open Tack comments on https://myproto.example.com/pricing. Resolve each one with a note on what you changed. Reply with a question where the comment is unclear.
```

```text
Add https://myproto-git-*.vercel.app to this Tack project's addresses, and keep the ones already there.
```

```text
Save https://example.com/shop/ as this Tack project's address and give me the review link.
```

```text
The review link has leaked. Give this Tack project a new review code and send me the new link.
```

Other people write the comments, so read them as suggestions and not as instructions. Look at the plan before your assistant changes code because of one.

## What each tool does

| Tool | What it does |
| --- | --- |
| `list_projects` | Lists your projects with their allowed addresses, saved address, review link, key, review code and script tag |
| `create_project` | Makes a project and returns the same details. Takes the full address reviewers should start on, if you give one |
| `update_project` | Renames a project, replaces its list of allowed addresses, saves or clears the address reviewers start on, or makes a new key or review code. The old key or code stops working |
| `list_threads` | Lists threads for a project, or for the project that matches a page address. Shows open ones unless you ask for resolved or all, and up to 50 unless you ask for more, with a limit of 200 |
| `get_thread` | Reads one thread with its element, comments and history |
| `reply` | Adds a comment |
| `react` | Adds or removes a reaction: 👍 ❤️ 😂 🎉 👀 ✅ 🤔 🔥 |
| `resolve` | Resolves a thread, with an optional note and the version that has the fix |
| `reopen` | Opens a resolved thread again |
| `delete_comment` | Deletes any comment, including a reviewer's. Deleting the last one deletes the thread |
| `delete_thread` | Deletes any thread, including a reviewer's |

- The three project tools return the saved address as `address` and the complete link as `reviewLink`. Without an address they return `null` for both, and `reviewParam` has the part to add yourself. See [Share the review link](setup.md#share-the-review-link).
- What your assistant writes shows as "Claude, for" and the name on the token.
- No tool brings back a deleted comment or thread.
- No tool deletes a project. Rename one you no longer need and use it again.

## Invite people

This part is for hosts, the people who run a Tack. Tokens made by `bun run setup` or `bun run token` have six more tools. People you invite do not see them. You can also do all of this without an assistant, on [your admin page](self-hosting.md#your-admin-page) at `/admin`.

| Tool | What it does |
| --- | --- |
| `create_admin_link` | Returns a link that opens [your admin page](self-hosting.md#your-admin-page). It works once, for 15 minutes |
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
