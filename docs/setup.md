# Add Tack to your project

You need the address of a Tack and a token for it. Both come from an invite, or from [running your own](self-hosting.md).

## Connect your assistant

For Claude Code, run this in your project's folder:

```sh
claude mcp add --transport http tack https://<your-tack-address>/mcp --header "Authorization: Bearer <token>"
```

The token works like a password. Keep it out of your project's files.

## Let your assistant do it

Start your assistant in the same folder and paste this message:

```text
Set up Tack in this app. Create a Tack project for it with its preview and production addresses. Put the script tag early in <head>. Follow https://<your-tack-address>/docs/setup.md. Then give me the review link.
```

The rest of this page is what it follows, and what to do by hand.

## The script tag

Creating a project with `create_project` returns the script tag, with the project's key in it. Put it early in `<head>`, on every page people should comment on.

The key is public, so you can commit it. The review code is not. Leave it out of the code.

### Plain HTML

```html
<head>
  <script src="https://<your-tack-address>/loader.js" data-tack-key="…" defer></script>
</head>
```

### Next.js

With the App Router, put the tag in the root layout, `app/layout.tsx`:

```tsx
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script src="https://<your-tack-address>/loader.js" data-tack-key="…" defer />
      </head>
      <body>{children}</body>
    </html>
  )
}
```

With the Pages Router, put the same tag inside `<Head>` in `pages/_document.tsx`.

`next/script` works too, with any strategy except `worker`. Its default starts later, so an app that changes the address as it loads can drop the review code before Tack reads it. The plain tag avoids that.

### Vite

Put the tag in the `<head>` of `index.html`, above your own `<script type="module">`. Vite leaves it as it is.

### Anything else

It has to be a classic script loaded from its own tag. It does nothing as `type="module"`, or when it is copied into your bundle, because it reads its settings from the tag that loaded it.

## Options

| Attribute | What it does |
| --- | --- |
| `data-tack-version` | Saves a version name with each new comment, such as a commit hash |
| `data-tack-shortcut="off"` | Leaves `C` and `Shift+C` to your prototype. Escape still leaves comment mode |
| `data-tack-theme` and others | Change the look, see [Themes](themes.md) |

## Allow the addresses

The project keeps a list of addresses people can post from. Add every address the prototype is served from.

- An address is `https://` and the host, with a port if it has one. Leave out the path and the slash at the end.
- `*` stands for part of a name, for previews such as `https://myproto-*.vercel.app`. It does not match a dot, and it cannot be in the last two parts of the host.
- A project can hold 20 addresses.
- `localhost` and `127.0.0.1` always work, on any port.
- `update_project` replaces the whole list, so include the addresses you want to keep.

On an address that is not listed, people can read comments but not sign in or post. Pages opened from `file://` cannot save comments.

### The address reviewers start on

A project can also save one full address, the page reviewers should start on. Tack uses it to make the complete review link, so the link works before the first comment. Send it as `address` in `create_project`, or add it later with `update_project`.

- Unlike the list above, it keeps its path, such as `https://example.com/shop/`. Several prototypes can share one host, so the bare domain is often the wrong page.
- It must be on an address in the list. It can be `http` or `https`, up to 2,000 characters, but not localhost.
- Give the exact address, without `*`.
- A review code or comment id in it is taken out before it is saved.
- To clear it, send `null` as `address` in `update_project`.

## Pages with a content security policy

Add the Tack address to `script-src` and `connect-src`. If your Tack uses Google sign-in, also add `https://lh3.googleusercontent.com` to `img-src` to show profile photos. Without it, people show as initials. To show Tack in its own font, add the address to `font-src` as well. Without it, Tack uses the system font.

Pages that enforce Trusted Types are not supported.

## Share the review link

`create_project`, `update_project` and `list_projects` return the complete link as `reviewLink` when the project has a [saved address](#the-address-reviewers-start-on). Share it as it is.

Without a saved address, or when that address is no longer in the list, `reviewLink` is `null`. Save the address, or make the link yourself: take the prototype's address and add `reviewParam`, which is `?review=<review code>`. If the address already has a `?`, add it with `&` in place of the `?`. It goes before any `#`.

If the prototype runs inside an iframe, use the iframe's own address for both.

Anyone with the link can read the comments. To post, react, resolve and move pins, people type a name or sign in with Google. [Whoever runs the Tack chooses](self-hosting.md#how-reviewers-comment). Send them [For reviewers](reviewers.md) if they want to know more.

If no comment button shows up, see [If something is wrong](troubleshooting.md#nothing-appears).
