# Known limits

## Commenting with just a name

For a Tack where [people type a name](self-hosting.md#how-reviewers-comment).

- Names are not checked. Anyone with the review link can write under any name, and your assistant reads what they write.
- Clearing the browser, a private window or another device makes a new guest, who cannot edit the earlier comments. Safari can clear a site's storage after 7 days without a visit.
- On a shared computer the next person continues as the last guest. Changing the name changes it on the earlier comments too.
- Nobody can be blocked, and there is no owner on the prototype, apart from an owner whose Google sign-in from before a switch still works. Your assistant can delete comments, and a new review code shuts people out.
- If the Tack switches to Google sign-in, comments from guests keep the typed name and get the label "Guest". They do not move to anyone's account.

## Signing in with Google

- Sign-in needs `https`, or localhost.
- A Tack uses Google sign-in or names, not both at once.
- Pages that send `Cross-Origin-Opener-Policy: same-origin` cannot receive the sign-in from its window.
- Google refuses to sign people in inside some apps' built-in browsers. Open the review link in a normal browser.
- A page whose Content Security Policy blocks images from `lh3.googleusercontent.com` shows initials instead of photos.

## Pins

- Pins follow elements by a CSS path unless the element has an `id`, `data-testid`, `data-id` or `data-tack-id`. After a layout change a pin can fade at its last spot or move onto a neighbouring element, for example when one of several similar items is removed. Add `data-tack-id` to things that matter.
- State that is not in the URL cannot be told apart from a removed element, so those pins stay on screen, faded. Comments from before pins had a saved spot wait in "Not on screen" until their element is seen once.
- A saved spot is a place on the page. In a page that scrolls inside its own container, a faded pin does not scroll with the content.
- Dragging a pin to the edge does not scroll the page.
- A comment without a pin on the page, such as one under "Not on screen", cannot be given a new place. You can still read, answer and resolve it in the list.
- Hover-only states cannot be commented on.

## What Tack cannot see

- Tack cannot see inside iframes, canvas, video or another component's closed shadow root. A comment on a web component is pinned to the component.
- Dialogs inside a page's shadow root are not detected.
- Clicks inside an iframe do not close an open thread.

## Working next to your page

- Pages that enforce Trusted Types are not supported.
- Inside an open modal the widget's element is placed in the dialog, where page code can see it (`:last-child`, child counts).
- Focus traps registered on `window` before Tack loads, and libraries that block `mousedown` outside their dialog, can block the widget.
- A `document` listener added after Tack mounts, and window listeners, do not see `focusout` when a dialog field loses focus to Tack.
- Clicking to comment closes a `popover="auto"`; the comment still lands.
- With the mouse wheel over the picker in comment mode, the page scrolls as usual, but an inner scrolling panel under the pointer does not.
- A typed letter `c` on a focused non-text control of the prototype, such as a custom select, toggles comment mode; use `data-tack-shortcut="off"` if that gets in the way.
- In Firefox, Tab from the last Tack button returns to the open card instead of moving on to the page.

## Touch

- Pinch zoom is not handled, inner scrollers do not scroll by finger in comment mode, an 8 px ring around a pin takes taps, and the iOS keyboard is untested on a real device.

## Look

- Tack's default look follows the system light or dark setting, not the prototype's. Lock it with `data-tack-mode`, see [Themes](themes.md).
- Two rounded themes, Arcade and Bubblegum, use a rounded font only on computers that have one.
- Field borders are below 3:1 contrast.
- Right-to-left layouts are not mirrored (comment text itself follows its own direction).

## Projects, spaces and invites

- An invited space can hold 20 projects. The host's own space has no limit.
- A project can be renamed but not deleted.
- A project's name and saved address are changed through the assistant. The admin page only shows them.
- An invited space has one token at a time. Only the host can replace a lost one, with a link.
- Invites are managed on the [admin page](look-after.md#your-admin-page) or through the assistant. Tack does not send the emails for you.
- The admin page opens for the owner of the host's space, or for whoever has an admin link.
- Revoking an invite or pausing a space does not remove the space, its comments or its owner.
- A space has one owner, and there is no way to hand it over.

## Slack

- A project sends to one channel. You connect it through your assistant, and the admin page does not show it.
- When Slack does not answer in time but did get the message, the same comments can come twice.
- Editing or deleting a comment in Tack changes nothing in Slack.
- Answers in Slack do not come back to Tack.

## Other

- Retrying after a save that timed out can post a duplicate.
- Design values, feedback kinds and before and after comparison are not built yet.
- The widget has no buttons to block a person yet. The API can do it.
