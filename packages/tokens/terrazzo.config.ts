import { readdirSync } from 'node:fs'
import { defineConfig } from '@terrazzo/cli'
import css from '@terrazzo/plugin-css'

const EXTENSION = 'com.afnizarnur.tack'

const others = readdirSync(new URL('./tokens/themes', import.meta.url))
  .map((file) => file.replace('.json', ''))
  .filter((id) => !id.startsWith('ink'))
  .sort()

const DARK = new Set([
  'console',
  'midnight',
  'darkroom',
  'nebula',
  'lantern',
  'ember',
  'tide',
  'sunset',
])

const block = (selector: string) => (contents: string) => `${selector} {\n  ${contents}\n}`

export default defineConfig({
  tokens: ['./tack.resolver.json'],
  lint: {
    rules: {
      // Terrazzo checks the default theme only. test/contrast.test.ts covers the rest.
      'a11y/min-contrast': [
        'error',
        {
          level: 'AA',
          pairs: [
            { foreground: 'theme.text-1', background: 'theme.surface' },
            { foreground: 'theme.text-2', background: 'theme.surface' },
            { foreground: 'theme.text-3', background: 'theme.surface' },
            { foreground: 'theme.accent-text', background: 'theme.accent' },
            { foreground: 'theme.tool-text', background: 'theme.tool' },
            { foreground: 'theme.tool-on-text', background: 'theme.tool-on' },
          ],
        },
      ],
    },
  },
  outDir: process.env.TACK_TOKENS_OUT ?? './build/',
  plugins: [
    css({
      filename: 'tokens.css',
      legacyHex: true,
      variableName: (token) => `--tack-${token.id.replace(/^[^.]+\./, '')}`,
      // Extensions merge across a resolver's files, so a colour that replaces a string still carries the string's CSS.
      transform: (token) =>
        token.$type === 'string'
          ? (token.$extensions?.[EXTENSION] as { css?: string } | undefined)?.css
          : undefined,
      permutations: [
        {
          input: { theme: 'ink' },
          include: ['base.**', 'mode.**', 'theme.**'],
          prepare: block(':host'),
        },
        {
          input: { theme: 'ink' },
          include: ['own.**'],
          prepare: block(':host([data-tack-theme="ink"])'),
        },
        {
          input: { theme: 'ink-dark' },
          include: ['mode.**', 'theme.**', 'own.**'],
          prepare: block(':host([data-tack-theme="ink"][data-tack-mode="dark"])'),
        },
        {
          input: { theme: 'ink-dark' },
          include: ['mode.**', 'theme.**', 'own.**'],
          prepare: (contents) =>
            `@media (prefers-color-scheme: dark) {\n${block(':host([data-tack-theme="ink"]:not([data-tack-mode]))')(contents)}\n}`,
        },
        ...others.map((id) => ({
          input: { theme: id },
          include: [...(DARK.has(id) ? ['mode.**'] : []), 'theme.**'],
          prepare: block(`:host([data-tack-theme="${id}"])`),
        })),
      ],
    }),
  ],
})
