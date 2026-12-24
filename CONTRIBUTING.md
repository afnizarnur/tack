# Contributing

Bug reports and fixes are welcome. For a new feature or a change in how something works, open an issue first, so we can agree on it before you spend time on it.

## Run it

You need [Bun](https://bun.sh).

```sh
bun install
bun run build
```

[Development](docs/development.md) explains the packages, how to run Tack on your own computer and what each test needs. You do not need a Cloudflare account for it.

## Before you send a pull request

```sh
bun run typecheck
bun run lint
bun run test
```

- If you change the widget, also run `bun run test:e2e`.
- Add a test for what you fix or add.
- If you change how something works, change its page in `docs/` too.
- Keep one change per pull request, and say what it does and why.

By contributing you agree that your work is shared under the [MIT license](LICENSE).

Please report security problems in private, as [SECURITY.md](SECURITY.md) explains.
