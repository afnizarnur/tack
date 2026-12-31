# If something is wrong

Find what you see, then try the causes in order.

## Nothing appears

Tack stays silent for people without a review code, so most causes look the same.

1. **You did not open the review link.** Tack shows only after someone opens the address with `?review=<review code>` in that browser. Each address needs it once, so a new preview address needs it again.
2. **The review code is wrong or was replaced.** Ask your assistant for the project's current review code.
3. **The app changed the address first.** A redirect, for example to a sign-in page, can drop `?review=` before Tack reads it. Open the review link on a page that does not redirect.
4. **The prototype is inside an iframe.** Tack reads the address of the page it is on. Put `?review=` on the iframe's own address.
5. **The script tag is wrong.** Check in the page source that it is there and has `data-tack-key`. It must not be `type="module"` or part of your bundle. See [The script tag](setup.md#the-script-tag).
6. **The page blocks it.** See [Your page's policy blocks Tack](#your-pages-policy-blocks-tack).
7. **The host paused your space.** Your assistant then gets `space_paused` as well. Ask the host about it.

If the toolbar is there and the pins are not, press `Shift+C`. They may be hidden.

## "Comments couldn't load. Try reloading."

The script runs but cannot get the comments.

- The page's policy does not allow the Tack address in `connect-src`.
- The key in the script tag is wrong, or was replaced with `update_project`.
- The Tack address cannot be reached. Open `https://<your-tack-address>/health`. It should show `{"ok":true}`.

## The address is not allowed

You see "This address isn't on the project's list" in the sign-in window, or "Comments can't be saved from this address" on the page.

Add the address to the project. Ask your assistant to do it with `update_project`, and to keep the addresses already there, because the list is replaced as a whole. Use the address without a path or a slash at the end. A `*` does not match a dot, so `https://*.example.com` does not cover `https://a.b.example.com`.

If the message says the page was opened as a file, serve it from localhost or a web address.

## Sign-in does not work

| What you see | Why, and what to do |
| --- | --- |
| "Your browser blocked the sign-in window" | Allow pop-ups for the prototype and try again |
| "Sign-in needs a secure (https) address." | Use `https` or localhost. A local network address such as `http://192.168.1.5:3000` does not work |
| "Sign-in isn't set up on this Tack yet." | The host has not added the Google settings. They can add them, or let people comment with a name. See [How reviewers comment](self-hosting.md#how-reviewers-comment) |
| "Couldn't save your name. Try again." | Tack could not be reached. Your text is still there, so press the button again |
| "Type your name to post." | This browser is no longer known. Type your name again. Earlier comments stay, but can no longer be edited from here |
| "This prototype isn't connected to Tack." | The key in the script tag is wrong or was replaced |
| "Sign-in couldn't reach your prototype." | The page sends `Cross-Origin-Opener-Policy: same-origin`, which cuts it off from the window. Use `same-origin-allow-popups` on the prototype |
| "Sign-in didn't finish." | It took more than 10 minutes, or the window blocked cookies. Close it and try again |
| Google says `redirect_uri_mismatch` | The host has to add `https://<your-tack-address>/auth/google/callback` to the Google client, exactly |
| Google refuses only some people | The Google app is still in testing, or the link is open inside another app. The host can publish the app. You can use a normal browser |
| The button stays on "Waiting for Google" | You closed the window. Press the button again |

## Your page's policy blocks Tack

The browser console names a content security policy when this happens. The policy must allow the Tack address in `script-src` and in `connect-src`. Tack loads a second script, `widget.js`, from the same address. If profile photos show as initials, add `https://lh3.googleusercontent.com` to `img-src`.

Pages that enforce Trusted Types are not supported.

## A pin is faded or in the wrong place

A pin fades when Tack cannot find its element, and stays at the last spot. Usually the element was removed, or the layout around it changed. A part that your app removes for a while, such as a menu when it closes, also counts as gone until it is back.

- Drag the pin to the right place, or choose "Place on page" in the thread's menu.
- To prevent it, give elements that matter an `id` or a `data-tack-id`. Ids that look generated are not used.

A comment under "Other states" was left on the same page with a different query string.

## Your assistant cannot connect

- Check that the address ends in `/mcp`, and run `claude mcp list` in the folder where you added Tack. Without `--scope user`, Claude Code connects it only there.
- `invalid_token` means the token is wrong, was revoked, or is missing the word `Bearer` before it. To replace it, run `claude mcp remove tack` and add it again. If you were invited and lost your token, ask the host for a new link.
- `rate_limited` means more than 300 requests in a minute from one network, or more than 120 from one invited space. Wait a minute.

If it connects but a tool fails:

| Error | Why |
| --- | --- |
| `not_found` | The project, thread or comment does not exist, or it is in another space |
| `no_project_matches` | No project lists that page's address. Give the assistant the project's name instead |
| `multiple_projects_match` | More than one project lists that address. Say which one. On localhost, every project matches |
| `invalid_input` | Often an allowed address with a path or a slash at the end, or more than 20 of them. A saved `address` has to be on an allowed address, and cannot be localhost |
| `project_limit` | An invited space already has 20 projects |
| `invalid_input` from `reply` or `resolve` | The text contains an invite or admin link, which anyone could use from a thread |
| `space_paused` | The host has paused this space. Ask them about it |

## The admin page

| What you see | Why, and what to do |
| --- | --- |
| "That Google account does not run this Tack." | Sign in with the owner email you gave during setup. If someone else signed in with it first, their Google account is the owner |
| "This page opens with a link that works once." | This Tack has no Google sign-in. Ask your assistant for an admin link, or [make one yourself](self-hosting.md#your-admin-page) |
| "This link doesn't work" | It was used already, or it is older than 15 minutes. Get a new one |
| A prototype has no Open button and no copy icon | Tack does not know its full address. Ask your assistant to [save it](setup.md#the-address-reviewers-start-on) |
| Open goes to the wrong page | Without a saved address, it opens the page of the newest comment. Ask your assistant to save the right one |
| You have to sign in again | The sign-in lasts 7 days |
| `{"error":"invalid_token"}` | You opened a route for tokens, such as `/admin/projects`. The page is at `/admin` |

## A person did not become the owner

This needs Google sign-in. The first person to sign in with the owner email becomes the owner. It must be the exact Google email from setup or the invite. If they were already signed in before that email was set, they need to sign out and sign in again.
