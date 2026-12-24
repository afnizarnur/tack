# Add Tack to your prototype

You need the address of a Tack and a token for it. Both come from the person who runs it. To run one yourself, see [Run your own](self-hosting.md).

## Connect your assistant

In Claude Code:

```sh
claude mcp add --transport http tack https://<your-tack-address>/mcp --header "Authorization: Bearer <token>"
```

The assistant can then create and update projects, list and read threads, reply, react, resolve, reopen and delete. Deleting the last comment of a thread deletes the thread, in the widget and through the assistant alike.

## Add the script

Ask your assistant to create a Tack project (`create_project`) with the addresses the prototype is served from. The answer includes the widget key, the review code and the script tag:

```html
<script src="https://<your-tack-address>/loader.js" data-tack-key="…" defer></script>
```

- Put it early in `<head>`. It must be a classic script, not `type="module"`. In Next.js use `next/script` or a plain tag in the root layout.
- Optional attributes: `data-tack-version` (shown as the deploy a comment was made on; nothing is recorded if you leave it out) and `data-tack-shortcut="off"` (keeps `C` and `Shift+C` for your prototype; Escape still leaves comment mode). Themes have their own attributes, see [Themes](themes.md).
- A page with a Content Security Policy must allow the Tack address in `script-src` and `connect-src`. Pages that enforce Trusted Types are not supported.

## Allow the addresses

- Add every address the prototype is served from to the project's allowed origins, with wildcards for previews such as `https://myproto-*.vercel.app`. Localhost is always allowed.
- On an address that is not listed, people can read comments but cannot post, and the widget says so.
- Pages opened from `file://` cannot save comments.

## Share the review link

The review link is the prototype's address with `?review=<review code>` added. If the prototype runs inside an iframe, it must be the iframe's own address.

Anyone with the link can read the comments. To post, react, resolve and move pins, people sign in with Google. [For reviewers](reviewers.md) explains the rest to the people you send it to.
