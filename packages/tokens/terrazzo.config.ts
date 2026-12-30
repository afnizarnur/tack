import { readdirSync } from 'node:fs'
import { defineConfig } from '@terrazzo/cli'
import css from '@terrazzo/plugin-css'

const EXTENSION = 'com.afnizarnur.tack'

const others = readdirSync(new URL('./tokens/themes', import.meta.url))
  .map((file) => file.replace('.json', ''))
  .filter((id) => !/^(ink|tack)(-dark)?$/.test(id))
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

const DARK_GROUPS = ['mode.**', 'theme.**', 'own.**']

// A theme that is light or dark with the system, unless the script tag locks it.
const followsSystem = (id: string) => [
  {
    input: { theme: `${id}-dark` },
    include: DARK_GROUPS,
    prepare: block(`:host([data-tack-theme="${id}"][data-tack-mode="dark"])`),
  },
  {
    input: { theme: `${id}-dark` },
    include: DARK_GROUPS,
    prepare: (contents: string) =>
      `@media (prefers-color-scheme: dark) {\n${block(`:host([data-tack-theme="${id}"]:not([data-tack-mode]))`)(contents)}\n}`,
  },
]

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
        ...followsSystem('ink'),
        {
          input: { theme: 'tack' },
          include: ['theme.**', 'own.**'],
          prepare: block(':host([data-tack-theme="tack"])'),
        },
        ...followsSystem('tack'),
        ...others.map((id) => ({
          input: { theme: id },
          include: [...(DARK.has(id) ? ['mode.**'] : []), 'theme.**'],
          prepare: block(`:host([data-tack-theme="${id}"])`),
        })),
      ],
    }),
  ],
})
