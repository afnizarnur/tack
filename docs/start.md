# Start here

With Tack, people leave comments on a live prototype, pinned to the thing they mean. You add one script tag to the prototype. Your coding assistant reads the comments, replies and resolves them through an MCP server.

## Who it is for

- **You have a prototype** on a web address or on your own computer, and want feedback on it. You need a Tack address and a token.
- **Someone sent you a review link.** You need nothing to read. To post, you type a name or sign in with Google, whichever that Tack uses. Go to [For reviewers](reviewers.md).

The script stays out of the way for everyone else. It shows nothing until someone opens the review link in their browser.

## Two ways in

- **Run your own.** Tack is open source and runs on your own Cloudflare account. One command sets it up. See [Run your own Tack](self-hosting.md).
- **Use an invite.** Someone who runs a Tack can send you a link. It gives you a private space on theirs, and a token. There is no open sign-up.

## The shortest path to a first comment

1. Get an address and a token. Run `bun run setup` for your own Tack, or open your invite link and accept.
2. Run the `claude mcp add` command you are shown. It connects Claude Code to Tack.
3. Open Claude Code in your project's folder and paste the message from [Add Tack to your project](setup.md#let-your-assistant-do-it).
4. Open the review link it gives you. It works on localhost too.
5. Press `C`, click something, write a comment, add your name or sign in with Google, and post.

Then ask your assistant to read the open comments. [Work with your assistant](assistant.md) has more to ask it.

If you run your own Tack, [your admin page](self-hosting.md#your-admin-page) at `/admin` lists all your prototypes, with their open comments and review links.
