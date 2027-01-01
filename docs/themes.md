# Themes

Add a theme to the [script tag](setup.md#the-script-tag). Everyone who opens the prototype sees it.

```html
<script src="https://<your-tack-address>/loader.js" data-tack-key="…" data-tack-theme="paper" defer></script>
```

- Light: `tack` (the default, also dark), `ink` (also dark), `paper`, `linen`, `oracle`, `office`, `iris`, `umia`, `aubergine`, `tomato`, `frost`, `bubblegum`, `taxi`, `arcade`
- Dark: `console`, `midnight`, `darkroom`, `nebula`, `lantern`, `ember`, `tide`, `sunset`

`tack` and `ink` follow the system's light or dark setting. `data-tack-mode="light"` or `"dark"` locks them. Every other theme always looks the same.

`ink` was the default until December 2026. To keep that look, add `data-tack-theme="ink"`.

`umia` was called `clover` until January 2027. The old name still works.

`tack` and `umia` share a layout of their own: rounder cards and buttons, livelier pins, and a shorter comments list. The list leaves out the last reply and the screen size of each comment. The other themes show both.

## Change the button colour

With the `tack` theme, `data-tack-accent` sets the colour of the main buttons:

```html
<script src="https://<your-tack-address>/loader.js" data-tack-key="…" data-tack-accent="blue" defer></script>
```

Use `red` (the default), `black`, `blue`, `green`, `yellow`, or your own colour as hex, such as `#6b2fb3`. Tack picks white or dark text to go with it. On a dark page, a colour that is too dark to see becomes a light button. People's markers keep their own colours.

## Change the shapes

Each theme picks five styles. Set one yourself to override it:

| Attribute | Options |
| --- | --- |
| `data-tack-pin` | `teardrop`, `speech`, `tag`, `tile` |
| `data-tack-avatar` | `round`, `square` |
| `data-tack-sidebar` | `floating`, `docked` (full height, on windows of 1100 px and wider) |
| `data-tack-rows` | `plain`, `ruled`, `cards` |
| `data-tack-motion` | `calm`, `crisp`, `springy` |

A name Tack does not know falls back to the default, with a warning in the console.

## Make your own

Start from the closest theme and change its tokens in your page's CSS:

```css
tack-root {
  --tack-surface: #ffffff;
  --tack-accent: #0a7a50;
  --tack-accent-hover: #086040;
  --tack-radius-md: 4px;
}
```

- Start from a theme other than `tack` or `ink`, or lock those with `data-tack-mode`. Otherwise your light colours can meet their dark ones. `tack` and `umia` also keep their round buttons and fields, whatever you set for the corners. `tack` and `ink` also keep their own hover, switch and tooltip colours, so for a dark look start from a dark theme.
- Check the contrast yourself. Tack only checks its own themes.
- Only the tokens below are safe to use. Others can change at any time.

| For | Tokens |
| --- | --- |
| Surfaces | `--tack-surface`, `--tack-surface-2` (fields), `--tack-raised` (menus), `--tack-card-fill` (a colour or gradient), `--tack-panel` (behind comments, on gradient themes), `--tack-backdrop` (a CSS filter, for see-through cards) |
| Lines | `--tack-line`, `--tack-edge`, `--tack-edge-width` |
| Text | `--tack-text-1`, `--tack-text-2`, `--tack-text-3`, `--tack-danger` |
| Buttons | `--tack-accent`, `--tack-accent-text`, `--tack-accent-hover`, `--tack-accent-edge` (a shadow) |
| Toolbar | `--tack-tool`, `--tack-tool-text`, `--tack-tool-text-1`, `--tack-tool-on`, `--tack-tool-on-text`, `--tack-tool-shadow` |
| Signals | `--tack-unread`, `--tack-ring-open`, `--tack-focus` |
| Type | `--tack-font`, `--tack-font-body`, `--tack-font-title`, `--tack-font-meta`, `--tack-body-size`, `--tack-weight-medium` |
| Corners | `--tack-radius-sm`, `--tack-radius-md`, `--tack-radius-lg`, `--tack-radius-pop` (menus), `--tack-radius-round` (toolbar and chips) |
| Shadows | `--tack-shadow-card`, `--tack-shadow-menu` |
| People, N is 0 to 7 | `--tack-pin-N`, `--tack-pin-text-N`, `--tack-person-N`, `--tack-person-text-N` |

## Add a theme to Tack

1. Add `packages/tokens/tokens/themes/<name>.json` with the same tokens as the others, and list it in `tack.resolver.json`. A dark theme also includes `dark.json`, and is named in `DARK` in `terrazzo.config.ts`.
2. Add its five styles to `THEMES` in `packages/widget/src/theme.ts`, and its name to the list at the top of this page.
3. Run `bun run --cwd packages/tokens build`, then the tests. They check contrast.
4. Run `bun run --cwd packages/widget shots:themes -g <name>` and look at it.
