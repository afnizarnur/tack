<div align="center">
  <img src=".github/icon.svg" width="64" alt="">
  <h1>Tack</h1>
  <p>Pin comments to a live prototype, and let an AI assistant read and resolve them.</p>
  <p><a href="https://tack.afnizarnur.com">Website</a> · <a href="docs/setup.md">Setup</a> · <a href="docs/reviewers.md">For reviewers</a> · <a href="docs/themes.md">Themes</a></p>
</div>

## Install

Create a project through the MCP (`create_project`). It gives you a key, a review code and a script tag to put early in `<head>`:

```html
<script src="https://<your-tack-address>/loader.js" data-tack-key="…" defer></script>
```

Running your own Tack, with its database and Google sign-in, is covered in [Setup](docs/setup.md).

## Use

1. Add `?review=<review code>` to the prototype's address and share that link.
2. Reviewers press `C`, click an element, write, and post. Anyone with the link can read, and posting needs a Google sign-in.
3. Connect your assistant, and it can read the threads, reply and resolve them:

```bash
claude mcp add --transport http tack https://<address>/mcp --header "Authorization: Bearer <token>"
```

Before you share it widely, read [Privacy and security](docs/privacy-and-security.md) and the [Known limits](docs/known-limits.md).

## Develop

```bash
bun install
bun run typecheck
bun run lint
bun run test
bun run build
```

What each package does, and what each test needs, is in [Development](docs/development.md).

## License

© [Afnizar Nur Ghifari](https://afnizarnur.com)
