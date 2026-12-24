# The demo

`demo.js` shows the real `widget.js` on a page with no server. It answers the widget's requests in the page, signs the visitor in as "You", and forgets everything on reload.

```html
<script type="application/json" data-tack-demo>
  {
    "agents": ["Claude, for Mira"],
    "samples": [
      {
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

It takes `theme`, `mode`, `pin`, `avatar`, `sidebar`, `rows` and `motion`; what you leave out goes back to the theme's own choice. The widget is put on the page again, so an open card or a half-written comment closes. Posted comments stay.

The page needs `script-src 'self'`, and nothing else for Tack: no `connect-src`, `img-src` or inline styles. Most pages also want `style-src 'self'; img-src 'self'` for their own stylesheet and icon.
