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
| `connect_slack` | Sends a project's new comments to a Slack channel, or stops. See [Get new comments in Slack](#get-new-comments-in-slack) |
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

## Get new comments in Slack

1. In Slack, make an [incoming webhook](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) for the channel you want. You get an address that starts with `https://hooks.slack.com/services/`.
2. Give it to your assistant:

   ```text
   Send the new comments on this Tack project to Slack: https://hooks.slack.com/services/…
   ```

Tack sends a test message first, and only keeps the address when Slack accepts it. To stop, ask your assistant to stop sending this project to Slack.

- New comments and replies from people go out, not what your assistant writes, and no edits, reactions or resolves.
- A message comes 2 to 4 minutes after the first new comment, with everything since then. It shows up to 10 comments.
- Each comment has a link that opens it. The link holds the review code, so anyone in the channel can read every comment in the project.
- The address works like a password for that one channel. Tack never shows it again, and `list_projects` only says `connected` or `failing`.
- `failing` means that Slack no longer takes the address, for example because the webhook was removed. Tack stops trying. Connect it again with a new one. Comments from before that are not sent.

## If you run the Tack

Your assistant can also invite people, pause their space and open your admin page. The people you invite do not see those tools. See [Invite people](look-after.md#invite-people).
