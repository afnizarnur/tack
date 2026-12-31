# The demo

`demo.js` shows the real `widget.js` on a page with no server. It answers the widget's requests in the page, signs the visitor in as "You", and forgets everything on reload.

```html
<script type="application/json" data-tack-demo>
  {
    "agents": ["Claude, for Mira"],
    "samples": [
      {
        "name": "headline",
        "on": "#headline",
        "at": [80, 50],
        "by": "Mira",
        "text": "Can this be shorter?",
        "ago": 40,
        "reactions": { "👍": ["Theo"] },
        "replies": [{ "by": "Claude, for Mira", "text": "Done.", "ago": 5 }],
        "resolved": { "by": "Claude, for Mira", "ago": 5 }
      }
    ]
  }
</script>
<script src="/demo.js" data-tack-theme="paper" defer></script>
```

`widget.js` has to sit next to `demo.js`. Do not add `loader.js` to the same page.

| Setting      | What it does                                                                        |
| ------------ | ----------------------------------------------------------------------------------- |
| `agents`     | Names shown as assistants. Everyone else is a person.                               |
| `pictures`   | Optional. Addresses of photos by name, such as `{ "Mira": "/mira.webp" }`.          |
| `name`       | Optional. Lets the page open this thread, see below. Each name once.                |
| `on`         | Selector of the element the pin sits on. If nothing matches, the sample is skipped. |
| `at`         | Where on that element, in percent from the left and top. The middle if left out.    |
| `by`, `text` | Who wrote it and what it says.                                                      |
| `ago`        | Minutes before the page was opened.                                                 |
| `reactions`  | Emoji and the names who picked it. Only the widget's own eight emoji.               |
| `replies`    | More comments, each with `by`, `text`, `ago` and `reactions`.                       |
| `resolved`   | Who resolved it, and how many minutes ago.                                          |

The script tag takes the same `data-tack-*` look attributes as `loader.js`. To change the look later:

```js
await window.tackDemo.setTheme({ theme: 'console', mode: 'dark' })
```

It takes `theme`, `mode`, `pin`, `avatar`, `sidebar`, `rows`, `motion` and `accent`; what you leave out goes back to the theme's own choice. The widget is put on the page again, so an open card or a half-written comment closes. Posted comments stay.

To open a sample's thread from the page, for example as the visitor scrolls to it:

```js
const opened = await window.tackDemo.openThread('headline')
```

It takes no focus, does not scroll, and the thread stays unread until the visitor uses it. It answers `false` and does nothing when the visitor is busy (a list, a draft or a thread of their own is open), and for good once they have closed a thread, used one, or started a comment. A click on the page closes the thread but does not count, since it may be a click on a link or a button; a page that wants it to count can stop calling. The page decides about reduced motion and narrow windows, where a thread is a sheet over the page.

In the widget this is `peek.ts`, one listener that is only added when the key is `demo`, plus `peek` in `state.ts`.

The page needs `script-src 'self'`, and nothing else for Tack: no `connect-src`, `img-src` or inline styles. `font-src 'self'` lets it use Inter from `/fonts`; without it the system font shows. Most pages also want `style-src 'self'; img-src 'self'` for their own stylesheet and icon.
