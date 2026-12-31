# Start here

Tack puts Figma-style comments on your live prototype. Your team says what they mean, right where they mean it. You add one script tag to the prototype, and your coding assistant can read the comments, reply and resolve them through an MCP server.

The script stays out of the way for everyone else. It shows nothing until someone opens the review link in their browser.

## From nothing to a first comment

1. **Set up your Tack.** You need [Bun](https://bun.sh) and a Cloudflare account; a free one is enough to start. Setup lists what it will do and asks before it changes anything.

   ```sh
   git clone https://github.com/afnizarnur/tack.git
   cd tack
   bun install
   bun run setup
   ```

   Have an invite? Open it, accept, and go on with step 2.

2. **Connect your assistant.** Setup and invites both end with this command, with your address and token in it. Run it in your prototype's folder.

   ```sh
   claude mcp add --transport http tack https://<your-tack-address>/mcp --header "Authorization: Bearer <token>"
   ```

3. **Ask it to add Tack.** Start Claude Code in the same folder and paste this message:

   ```text
   Set up Tack in this app. Create a Tack project for it with its preview and production addresses. Put the script tag early in <head>. Follow https://<your-tack-address>/docs/setup.md. Then give me the review link.
   ```

4. **Leave a comment.** Open the review link it gives you, which works on localhost too. Press `C`, click something, write, add your name or sign in with Google, and post.

5. **Let it fix something.** Paste this in the same place:

   ```text
   Read the open Tack comments on this project. Fix each one, reply with what you changed, then resolve it.
   ```

## Where to go next

- **Share the link.** Anyone with it can read the comments. Send [For reviewers](reviewers.md) along if they want to know more.
- **Ask for more.** [Work with your assistant](assistant.md) has other things to ask, and what each tool does.
- **See all your prototypes.** [Your admin page](look-after.md#your-admin-page) lists them with their open comments. You can also [invite people](look-after.md#invite-people) to your Tack from there.

If a step does not work, see [If something is wrong](troubleshooting.md).
