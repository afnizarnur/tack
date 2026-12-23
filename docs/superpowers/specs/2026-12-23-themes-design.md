# Tack: themes

Status: approved by Afnizar on 2026-12-23. A builder check was done on 2026-12-23 and its gaps are closed here.

## Why

Mostly for fun. Tack should be easy to restyle, so it can match a company's design system or simply have a personality. The value is in the themes themselves, so the machinery stays small.

## What Afnizar decided

- Tack's design tokens are built with [Terrazzo](https://terrazzo.app/).
- Tack ships 20 themes. Each is a different UI style found on Mobbin, and none is named after a company.
- For now the prototype's owner picks the theme on the script tag. People can also build their own.
- Pins, avatars, toolbar and comments sidebar change with the theme too, not only colours.
- Every pin points at its spot and is filled with the person's colour. The toolbar is always compact, floating and in the same place. The unread colour belongs to the theme.
- The look of the mockup is approved: `docs/design/theme-mockup/index.html`. Broadsheet, Grove, Lichen and Poster were rejected and are not in it.

Everything below that is not in this list is a proposal.

## Goals

- `data-tack-theme="paper"` on the script tag restyles all of Tack for everyone who opens that prototype.
- Without the attribute, Tack looks as it does today, apart from the Ink ring fix below.
- Someone can match their own design system with a few lines of CSS, without forking Tack.
- Adding a theme means adding one token file and one line of choices.

## Non-goals

- A theme picker for reviewers, a theme editor, themes saved per project, or theme tools in the MCP. The token files leave room for these later.
- Behaviour or copy that differs by theme. Layout stays the same apart from the named choices and the small theme details listed below.
- Loading web fonts. Themes use fonts already on people's computers.
- A dark version of every theme.

## What would make this a failure

- A theme makes a comment harder to read, or a pin harder to find.
- Today's prototypes look different after the deploy when nobody asked for a theme.

## Approaches

Where a theme is chosen:

1. **On the script tag (picked, for now).** Smallest. Everyone sees the owner's theme.
2. **The same, plus a picker in Tack.** Reviewers can switch. One more menu to maintain.
3. **Saved on the server.** Claude could change a theme without a redeploy. Needs a database change and checks on saved values.

What a theme is made of:

1. **Tokens plus a few named choices (proposed).** Tokens cover colour, font, corners and shadow. Five named choices cover shapes and movement that tokens cannot. Custom themes get the same choices.
2. **Tokens only.** Simplest, but no pin shapes or sidebar styles.
3. **Free CSS per theme.** No limits, but every change to the widget can break 20 themes. The mockup works this way and should not be copied as is.

## Design

### Using a theme

```html
<script src="https://<tack>/loader.js" data-tack-key="…" data-tack-theme="paper" defer></script>
```

- The loader already copies every `data-tack-*` attribute to the widget script, so it needs no change.
- An unknown name falls back to Ink and logs one console warning.
- The theme is read once, when the widget starts.
- Ink follows the computer's light or dark setting. `data-tack-mode="light"` or `"dark"` locks it, for a prototype that has only one mode. Other themes have one mode and ignore it.

### Making your own

Start from any theme, override tokens on `tack-root` in the page's own CSS, and pick shapes on the script tag:

```html
<script … data-tack-theme="linen" data-tack-pin="tag" data-tack-sidebar="docked"></script>
<style>
  tack-root {
    --tack-surface: #fff;
    --tack-accent: #0a7;
    --tack-radius-md: 4px;
  }
</style>
```

- This works because page rules on the element win over the widget's `:host` rules, and `all: initial` does not reset custom properties. A browser test must prove it.
- When starting from Ink, also set `data-tack-mode`, or write the colours for both modes. Otherwise light custom colours can meet dark-mode text. The README says so.
- Only the tokens in the theme layer are public. The README lists them. Internal tokens can change at any time.
- Contrast in a custom theme is the author's responsibility, and the README says so.

### Tokens

New package `packages/tokens`: DTCG JSON files, a resolver with one `theme` modifier, and a Terrazzo config. It builds one CSS file that the widget imports in place of the token block at the top of `styles.css`. The generated file is committed, and a check fails if it is out of date.

Three layers:

1. **Base:** values no theme changes. Spacing, control sizes, icon sizes, the type sizes not listed below, motion, layering, Google's button colours.
2. **Theme (public, about 36, plus the people colours):**
   - Surfaces: card fill (a colour or a gradient), surface, field, raised, line, edge colour, edge width, blur
   - Text: primary, secondary, tertiary, danger
   - Accent: fill, text on it, hover
   - Toolbar: fill, text, muted text, active fill, active text
   - Signals: unread, open pin ring, focus
   - Fonts: body, title, meta, comment text size, medium weight
   - Corners: small, medium, large, round
   - Shadows: card, menu, toolbar, primary button
   - People: eight pin fills, eight avatar fills, and the text on each, 32 in all. A custom theme can leave these out and keep its starting theme's people.
3. **Derived:** values that follow from the theme layer through `var()` and `color-mix()`, such as hover, press, scrollbar and chip tint. A custom theme gets these for free. Browsers without `color-mix()` get a plain fallback, as today.

Existing `--tack-*` names stay where the meaning is the same.

Each theme becomes one `:host([data-tack-theme="…"])` block. The attribute has the `tack` prefix because many prototypes use `data-theme` themselves. Ink is the plain `:host` block, plus today's dark block under `prefers-color-scheme`, which applies to Ink only.

### Named choices

Each theme sets these. An attribute on the script tag overrides them.

| Choice | Options |
| --- | --- |
| `pin` | `teardrop`, `speech`, `tag`, `tile` |
| `avatar` | `round`, `square` |
| `sidebar` | `floating`, `docked` (full height, flush to the right edge) |
| `rows` | `plain`, `ruled`, `cards` |
| `motion` | `calm`, `crisp`, `springy` |

The widget puts the theme and the five choices on the host element as data attributes, and the CSS keys off them. The widget does not react if the page changes them later.

A docked sidebar needs room beside the toolbar, which stays centred on the window. Below a window width of 1000 px, `docked` falls back to `floating`, which stops above the toolbar as today. The mockup's large view moves the toolbar left only to fit the frame. Do not copy that.

### Theme details

The approved look wins over tidiness. Some themes have a detail of their own, in one small CSS file per theme. These are not public:

- **Paper:** a seal ring in the pin. **Nebula:** a glow. **Ember, Sunset:** a rim on the pin.
- **Midnight, Nebula, Frost:** a soft shine on the pin.
- **Arcade:** thick bottom edges, and separate toolbar buttons with no bar behind them and no Tack mark.
- **Oracle:** joined toolbar cells.
- **Linen, Bubblegum:** a slightly taller toolbar.
- **Console:** a decorative `>` before the sidebar title and the open row, hidden from screen readers.
- **Paper, Iris, Lantern:** a larger sidebar title.
- **Tomato:** a coloured sidebar header. **Taxi:** coloured card and sidebar headers.
- **Aubergine:** a coloured card header and a fully purple sidebar. It does this by setting the theme tokens again inside the sidebar, so a thread opened there is readable too.
- **Sunset, Tide:** smoky panels.

A detail file may set colour, border, shadow, filter, background, radius, title size and the toolbar's own height, gap and inner padding. It may not move a part, resize the card or sidebar, or change what a control does. Toolbar height goes through `--tack-bar-height`, so notices and phone sheets keep their distance.

### The viewer's own colour

- The outline and label drawn on the prototype in comment mode keep the viewer's own colour, using their pin fill, in every theme. It sits on the page, where an accent such as Taxi's yellow would be hard to see.
- Reactions you added use the theme's accent. In Ink they keep your own colour, as today.

### Pins

- Each pin is one inline SVG path. The fill, the gap, the ring and the outer line are strokes of that same path, so the outline always follows the whole shape, tail included.
- The four paths share a 28 px body. The bottom-left tip is the spot. `speech` and `tag` have a tail about 5 px below the body, so those pins sit 5 px higher to keep the tip on the spot.
- `PIN_SIZE`, clustering, dragging and card placement keep using the 28 px body.
- The person's initials, Google photo, Claude's spark or the cluster count sit in the body. A photo is a circle inside the shape, as today.
- States stay as today: open has a ring, unread has a ring in the unread colour, resolved is faded, lost is faded. Rings have a line on both sides, so they show on light and dark pages.
- A person keeps the same colour slot (the existing hash) in every theme. Each theme has its own tone for the eight slots.

### Ink

Ink is today's look and the default. One proposed change: its open-pin ring gets the same outer line, because today it disappears on dark pages. Its pin is redrawn as SVG with the same measurements.

### Themes

| Theme | Mode | Pin | Avatar | Sidebar | Rows |
| --- | --- | --- | --- | --- | --- |
| Ink | light and dark | teardrop | round | floating | plain |
| Paper | light | teardrop | round | floating | ruled |
| Linen | light | speech | round | floating | cards |
| Oracle | light | tag | round | docked | ruled |
| Office | light | speech | round | docked | ruled |
| Iris | light | teardrop | round | floating | plain |
| Console | dark | tag | square | docked | plain |
| Midnight | dark | tile | square | floating | plain |
| Darkroom | dark | teardrop | round | floating | plain |
| Nebula | dark | teardrop | round | floating | plain |
| Lantern | dark | teardrop | round | floating | plain |
| Ember | dark | teardrop | round | floating | plain |
| Aubergine | light | tile | square | docked | plain |
| Tomato | light | speech | round | floating | plain |
| Frost | light | teardrop | round | floating | plain |
| Tide | dark | tile | round | floating | cards |
| Sunset | dark | teardrop | round | floating | cards |
| Bubblegum | light | teardrop | round | floating | cards |
| Taxi | light | tag | round | floating | plain |
| Arcade | light | tile | square | floating | cards |

A theme other than Ink keeps its one mode whatever the computer's setting.

Colours, fonts and corners come from the mockup's `themes.mjs`, `parts.mjs` and `pins.mjs`, converted to DTCG values. The mockup is a visual reference, not code to reuse.

### Motion

Approved by Afnizar on 2026-12-23 in a playable demo, for Ink too.

- **Drop a pin:** a pin you place, or one that arrives from someone else, falls a few pixels onto its spot. Your pin does not move again when you post.
- **Open and close:** the card grows out of its pin and goes back into it. Closing takes about half as long.
- **React:** the emoji pops and the number rolls up when a count goes up.
- **New reply:** it slides in under the others. A pin that becomes unread sends out one soft ring, once.
- **Resolve:** as in Figma, there is no tick. The card goes back into its pin, then the pin shrinks away. Pins in the Resolved list are faded and have no badge.
- **Sidebar:** slides in from its edge and leaves the same way, faster.

Each theme has a fifth choice, `motion`: `calm` (no bounce, most themes), `crisp` (short and almost flat: Oracle, Office, Console, Darkroom) or `springy` (a little bounce: Tomato, Bubblegum, Taxi, Arcade). `data-tack-motion` overrides it.

Things opened with the keyboard, stepping between comments and hover do not get this motion. With reduced motion, parts only fade. It uses CSS only, with no animation library.

### Parts the mockup does not show

The composer, menu, emoji picker, tooltips, element outline and label, errors, sign-in row, empty states and phone sheets use the same tokens, with no special design. On phones, a docked sidebar becomes today's sheet. The Google button keeps Google's colours, using its dark version in dark themes. Afnizar reviews screenshots of these.

## Constraints

- Starts after Google sign-in is merged, since both change `styles.css`. This branch is then updated from main.
- The widget stays one file. All 20 themes ship inside it, which should add about 10 kB compressed to today's 51 kB. If the total passes 65 kB, stop and load themes separately.
- No change to the API, database or MCP.
- Works in current Chrome, Firefox and Safari. Blur falls back to a nearly solid surface.
- `p deploy --tack` lives in another repo and does not pass a theme. Adding that is a small follow-up. Until then, put the attribute in the page's own script tag.

## Checks

- Terrazzo's `a11y/min-contrast` rule fails the build when text, secondary text, buttons, toolbar text or initials fall below 4.5 to 1. Aubergine's sidebar colours are checked as their own set. See-through and gradient surfaces are checked by a script against their worst case, since the rule compares two solid colours.
- Unit tests: theme lookup, fallback for unknown names, attribute overrides, and the mode lock.
- Browser tests: a theme applies, a page override wins, Ink is unchanged without the attribute, each pin tip lands on its spot, Ink alone follows the system's dark setting, and a docked sidebar never covers the toolbar.
- Screenshots of every theme on a light and a dark page, with the card, sidebar, menu, composer and phone sheet, for Afnizar to review before deploy.

## Left to the builder

- Exact token names in the theme layer, file layout inside `packages/tokens`, and how the generated CSS is imported.
- Order of work, as long as Ink on the new tokens lands first and is compared with today's screenshots before any other theme is added.
- How smoky panels, headers and other theme details are written, within the limits above.
