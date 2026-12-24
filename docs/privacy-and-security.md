# Privacy and security

## Privacy

- A comment stores: the page address including its query string (a hash is kept only when it is used for routing, such as `#/settings`), the window size, light or dark, the browser's user agent, who wrote it, the element's visible text (up to 500 characters) and a trimmed copy of its markup.
- For each person who signs in, Tack stores their Google name, email, the link to their photo and Google's id for them. Google's access keys are not kept. Everyone with the review link can see names and photos. Only an owner can see emails.
- Photos load from Google's servers in each reviewer's browser.
- Typed field values and password fields are never stored.
- The kept attributes are `id`, `class`, `role`, `type`, `name`, `for`, `placeholder`, `alt`, `title`, `aria-label`, `href` and `src` (address and path only), `disabled`, `open`, `lang`, `dir`, and the test and id data attributes (`data-testid`, `data-test`, `data-cy`, `data-qa`, `data-id`, `data-tack-id`).
- Put `data-tack-ignore` on any part that shows real data, including text your app renders from what someone typed. Tack then stores no text, markup or ids from it, only its position in the page.
- Do not open a review link on a URL that carries a token in its query string.

## Security

- The project key is public. The review code is a shared, low-secrecy password.
- The code and your sign-in are kept in the prototype's own `localStorage`, so any script on the prototype can read them. With them, that script can read every comment in the project and act as you, in that project. It cannot reach your Google account.
- Prototypes under one address, such as `example.com/a/` and `example.com/b/`, share this storage. A script on one can use the sign-ins of the others, and an owner's sign-in can also delete comments and look up emails. Only put prototypes you trust on a shared address, and give others their own subdomain.
- A wildcard address such as `https://myproto-*.vercel.app` also matches names strangers can register. Use exact addresses where you can.
- Signing out, or 30 days without use, ends the sign-in on the server too. If you sign out while offline, it only ends in that browser until the 30 days pass.
- A Google account stops simple bots. A real person can still post spam. The API can block a person (`/v1/blocks`, owners only), but the widget has no buttons for it yet. Replacing the review code shuts out everyone who does not get the new link.
- Analytics that record the first page URL may record the code.
- If a link leaks, replace the code with `update_project`. Everyone's widget then disappears on its next sync, losing any unsent text, until they get the new link.
