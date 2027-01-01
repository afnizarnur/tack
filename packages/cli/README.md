# Tack

This sets up your own Tack on Cloudflare. To add Tack to a prototype, use the [script tag](https://tack.afnizarnur.com/docs/setup).

[Tack](https://tack.afnizarnur.com) puts Figma-style comments on your live prototype. People open a review link, click the thing they mean and write. Your coding assistant reads the comments, fixes what they ask for and replies.

## Set it up

```sh
bunx @afnizarnur/tack
```

You need [Bun](https://bun.sh), [Git](https://git-scm.com) and a Cloudflare account; a free one is enough to start.

It downloads Tack into a `tack` folder, installs it and starts the setup. Setup asks a few questions, lists what it will do, and asks before it changes anything on your Cloudflare account. Keep the folder afterwards: it holds your settings, and you update Tack from it.

To only see the steps, add `--dry-run`. It still downloads Tack, and changes nothing on Cloudflare.

[Run your own Tack](https://tack.afnizarnur.com/docs/self-hosting) has the details. The code is on [GitHub](https://github.com/afnizarnur/tack).

## License

MIT
