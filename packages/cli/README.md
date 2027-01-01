<div align="center">
  <img src="https://raw.githubusercontent.com/afnizarnur/tack/main/.github/app-icon.svg" width="64" alt="">
  <h1>Tack</h1>
  <p>Figma-style comments on your live prototype. Your team says what they mean, right where they mean it.</p>
  <p><a href="https://tack.afnizarnur.com">Try it</a> · <a href="https://tack.afnizarnur.com/docs">Docs</a> · <a href="https://tack.afnizarnur.com/docs/self-hosting">Run your own</a> · <a href="https://github.com/afnizarnur/tack">GitHub</a></p>
</div>

<img src="https://raw.githubusercontent.com/afnizarnur/tack/main/.github/shot.png" width="100%" alt="Tack's own site, with comments pinned to the headline and to a sample checkout page. One thread is open, next to the shipping row.">

This sets up your own Tack on Cloudflare:

```bash
bunx tackit
```

You need [Bun](https://bun.sh), [Git](https://git-scm.com) and a Cloudflare account; a free one is enough to start.

It downloads Tack into a `tack` folder, installs it and starts the setup. Setup asks a few questions, lists what it will do, and asks before it changes anything on your Cloudflare account. Keep the folder afterwards: it holds your settings, and you update Tack from it with `bun run update`.

To only see the steps, add `--dry-run`. It still downloads Tack, and changes nothing on Cloudflare.

**Adding Tack to a prototype?** You do not install this package for that. Use the [script tag](https://tack.afnizarnur.com/docs/setup).

## License

[MIT](https://github.com/afnizarnur/tack/blob/main/LICENSE) © [Afnizar Nur Ghifari](https://afnizarnur.com)
