# Tack: pins, unread and sidebar

Status: approved by Afnizar on 2026-12-22.

## Why

First real use on the Umia prototypes showed four problems: a new reply is easy to miss, the comment box carries a history nobody needs, a pin vanishes when its element does, and the sidebar shows the clicked element instead of the comment. Tack should feel like Figma's comments here.

## What Afnizar decided

- New replies show an indicator, and it goes away once the thread is opened. The open thread's pin looks clearly active.
- History leaves the comment box.
- Pins can be dragged anywhere. A pin follows what it was dropped on, and stays in place if that is removed.
- A pin shows only on the state it was left on. If Tack can't tell, it stays, faded.
- The sidebar shows the comment text.
- Also in this round: copy link, next and previous, hide pins, close the thread when the state changes.

Everything below that is not in this list is a proposal.

## Approaches

How a pin remembers its place:

1. **Spot plus the element underneath (picked, as the best UX).** Survives reflow and removal. A pin dropped on something that moves will move with it.
2. **Spot only.** Simplest, but points at the wrong thing after a reflow or on another screen width.
3. **Attach or detach per pin.** Most control, but one more decision on every comment.

## Design

### Unread

- A thread is unread when its newest comment by someone else is newer than the last time you opened it. Your own replies, resolves, moves and edits never make it unread.
- An unread pin has a dot. So does a cluster holding an unread thread, and the toolbar's comments button when any open thread in the project is unread. The sidebar row keeps its dot.
- Opening the thread clears it. A reply that arrives while the thread is open counts as read.
- Still tracked per browser. New replies arrive with the existing sync, at most about 30 seconds late.

### Active pin

- The open pin gets a much stronger selected look than today's thin ring, and sits above other pins. Hover and keyboard focus stay lighter, so the three don't look alike.
- Final values are chosen by looking at it in the browser, light and dark.

### Comment box

- The History section is removed. The events are still stored and still returned by the MCP.
- A resolved thread shows one line: "Resolved by Nico, 2h ago".

### Clicking outside

- Clicking the page closes the open thread or cluster list, and the click still does its normal thing on the prototype.
- A half typed reply or edit is kept, and is there when the thread is opened again.
- Clicking another pin switches straight to that thread. Scrolling, and selecting text on the page, do not close it.
- A new comment with no text closes too. One with text stays open, as today, because it has no pin to come back to.
- A thread open inside the sidebar stays open.

### Pins

- Drag any single pin, by mouse or touch. A small movement threshold keeps a click a click. Esc cancels. Clusters open as they do now and can't be dragged.
- Nothing about elements is shown while dragging. On drop, Tack saves the new element and position, plus the spot on the page: distance from the top in pixels, distance across as a share of page width.
- Element found: the pin sits on it, as today. Element hidden, such as in a closed dialog: the pin is hidden, as today. Element gone: the pin shows at its saved spot, faded.
- The saved spot is refreshed when a thread's element is found somewhere clearly different on the same screen size, at most once per thread per page load. This also gives existing comments a spot. A refresh never overwrites a newer drag.
- A lost comment that has no spot yet stays in the sidebar, with "Place on page" in the thread's menu. That menu item works on every thread, so a pin can be moved without dragging.
- Anyone with the review link can move any pin. Moving does not mark a thread unread or change its order in the list.
- If saving a move fails, the pin goes back and a notice says so.

### States

- A state is the page's query string, compared without order, `review`, `tack` and `utm_*`. A pin shows only when its saved query matches the current one. This also applies to parts shared by every state, such as a header.
- Threads from other states are listed in the sidebar under "Other states", and choosing one goes there with the thread open.
- State that is not in the URL can't be told apart from a removed element, so those pins show faded at their spot.
- Dragging a pin, or using "Place on page", moves the thread to the state you are looking at.
- When the page or state changes, the open thread closes. If a reply is half typed, it is kept as a draft and is there when the thread is opened again.

### Sidebar

- A row shows the author, time, the first comment on up to two lines, and, when there are replies, the latest one on one line with its author's name.
- The clicked element's text is no longer shown in rows. Reply count and screen size stay.
- Search covers the first comment and the latest reply, as well as names and page paths.

### Copy link

- "Copy link" in the thread's menu copies the thread's page address with the review code and `tack=<thread id>`.
- Opening it loads the page and state, scrolls to the pin and opens the thread. `tack` is removed from the address, as `review` is. A deleted thread shows the existing "That comment was deleted." notice.
- The link gives access to all comments in the project, the same as the review link.

### Next and previous

- Two arrows in the thread's header step through open comments on this page and state, in the order they appear on the page, wrapping around. With one comment they are not shown.

### Hide pins

- `Shift+C` or a button in the toolbar hides and shows all pins. Turning on comment mode, choosing a row or opening a comment link shows them again. A reload shows them too.
- The button keeps the unread dot off the page: with pins hidden, only the toolbar shows it.

## API

- The thread list also returns the first comment and the latest comment (author, text, time).
- One new endpoint saves a thread's position. It takes the element anchor, the spot and the page address, or the spot alone for a quiet refresh.
- The spot lives inside the stored anchor, which is JSON, so no database migration is needed. Old anchors without a spot stay valid.
- A cached older widget must keep working against the new API, so the API is changed only by adding fields.

## Not in this round

Slack notifications (next), "ready to check" status, mentions, sign-in, screenshots.

## Would make it a failure

- Pins piling up on screens they aren't about.
- A pin jumping on its own while someone is reading.
- Dragging that makes a normal click on a pin unreliable.

## Checks

- Unit tests for unread, state matching, position fallback and refresh rules, and the API.
- Browser tests in desktop, touch and Firefox for drag, cancel, a failed save, a removed element, a state change with a half typed reply, and a comment link.
- Screenshots of the pins, thread and sidebar for Afnizar before polishing.

## Left to the builder

Exact visual values, drag threshold, refresh distance, icons, and how the code is split.
