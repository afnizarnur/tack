# Start here

With Tack, people leave comments on a live prototype, pinned to the thing they mean. You add one script tag to the prototype. Your coding assistant reads the comments, replies and resolves them through an MCP server.

The script stays out of the way for everyone else. It shows nothing until someone opens the review link in their browser.

## The shortest path to a first comment

1. **Get an address and a token.** To run your own Tack, [set it up](self-hosting.md). With an invite, open the link and accept. Both give you the two things you need.
2. **Connect your assistant.** Run the command you are shown in your project's folder. For Claude Code it looks like this:

   ```sh
   claude mcp add --transport http tack https://<your-tack-address>/mcp --header "Authorization: Bearer <token>"
   ```

3. **Ask it to add Tack.** Open Claude Code in the same folder and paste the message from [Add Tack to your project](setup.md#let-your-assistant-do-it).
4. **Open the review link** it gives you. It works on localhost too.
5. **Leave a comment.** Press `C`, click something, write, add your name or sign in with Google, and post.

Then ask your assistant to read the open comments. [Work with your assistant](assistant.md) has more to ask it.

## Two ways in

- **Run your own.** Tack is open source and runs on your own Cloudflare account. One command sets it up. See [Run your own Tack](self-hosting.md).
- **Use an invite.** Someone who runs a Tack can send you a link. It gives you a private space on theirs, and a token. There is no open sign-up.

If you run your own Tack, [your admin page](self-hosting.md#your-admin-page) at `/admin` lists all your prototypes, with their open comments and review links.

## Someone sent you a review link?

You need nothing from here to read the comments. To post, you type a name or sign in with Google, whichever that Tack uses. See [For reviewers](reviewers.md).
