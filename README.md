<div align="center">
  <img src=".github/app-icon.svg" width="64" alt="">
  <h1>Tack</h1>
  <p>Figma-style comments on your live prototype. Your team says what they mean, right where they mean it.</p>
  <p><a href="https://tack.afnizarnur.com">Try it</a> · <a href="docs/start.md">Docs</a> · <a href="docs/self-hosting.md">Run your own</a> · <a href="docs/reviewers.md">For reviewers</a></p>
</div>

<img src=".github/shot.png" width="100%" alt="Tack's own site, with comments pinned to the headline and to a sample checkout page. One thread is open, next to the shipping row.">

You add one script tag to a prototype. People open a review link, click the thing they mean and write. Your coding assistant reads the comments through an MCP server, fixes what they ask for, replies and resolves them.

## Install

Tack runs on your own Cloudflare account. You need [Bun](https://bun.sh) and [Git](https://git-scm.com); a free Cloudflare account is enough to start.

> [!IMPORTANT]
> This creates a Worker and a database on your Cloudflare account. It lists what it will do and asks first. Add `--dry-run` to only see the steps.

```bash
bunx tackit
```

It downloads Tack into a `tack` folder, which you keep for updates. Then it asks how people comment: with just a name, or with Google sign-in. It ends with the command that connects your assistant. [Run your own Tack](docs/self-hosting.md) has the details.

**Have an invite?** Then there is nothing to install. Open the link and accept. You get a private space on that person's Tack, a token and the command to run.

## Use

1. Run the `claude mcp add` command you were given, in your project's folder.
2. Open Claude Code there and paste this message, with your Tack's address in it:

   ```text
   Set up Tack in this app. Create a Tack project for it with its preview and production addresses. Put the script tag early in <head>. Follow https://<your-tack-address>/docs/setup.md. Then give me the review link.
   ```

3. Open the review link, press `C`, click something and write. Anyone with the link can read. To post, people type a name or sign in with Google, whichever this Tack uses.
4. Ask your assistant to read the open comments and fix them.

If you run your own Tack, `https://<your-tack-address>/admin` shows how many comments are open, on which prototypes, and the people you invited. See [Look after your Tack](docs/look-after.md).

To add it by hand, or to use Next.js or Vite, see [Add Tack to your project](docs/setup.md). Before you share a link widely, read [Privacy and security](docs/privacy-and-security.md) and the [Known limits](docs/known-limits.md).

| Read more | |
| :-- | :-- |
| [Work with your assistant](docs/assistant.md) | What to ask it, and what each tool does |
| [Look after your Tack](docs/look-after.md) | Your admin page, inviting people, updating and tokens |
| [Themes](docs/themes.md) | 21 themes, a button colour, and how to make your own |
| [If something is wrong](docs/troubleshooting.md) | Causes and fixes, sorted by what you see |

## Develop

```bash
bun install
bun run typecheck
bun run lint
bun run test
bun run build
```

What each package does, and what each test needs, is in [Development](docs/development.md). To send a change, read [Contributing](CONTRIBUTING.md) first. To report a security problem, see [Security](SECURITY.md).

## License

[MIT](LICENSE) © [Afnizar Nur Ghifari](https://afnizarnur.com)
