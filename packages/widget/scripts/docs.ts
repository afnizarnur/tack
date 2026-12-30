import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { THEMES } from '../src/theme'
import { buildDocs, PAGES } from './docs-lib'
import { themeCss, themePicker } from './theme-picker'

const root = join(import.meta.dir, '../../..')
const dist = join(import.meta.dir, '../dist')

try {
  const tokens = readFileSync(join(root, 'packages/tokens/generated/tokens.css'), 'utf8')
  const files = buildDocs({
    pages: PAGES,
    read: (slug) => readFileSync(join(root, 'docs', `${slug}.md`), 'utf8'),
    exists: (path) => existsSync(join(root, path)),
    extras: {
      start: () => ({
        opening: {
          title: 'What brings you here?',
          links: [
            { to: 'setup', name: 'I have a prototype', text: 'Put Tack on it and get feedback.' },
            {
              to: 'reviewers',
              name: 'I got a review link',
              text: 'How to comment. Takes a minute.',
            },
            {
              to: 'self-hosting',
              name: 'I want my own Tack',
              text: 'Run it on your Cloudflare account.',
            },
          ],
        },
      }),
      setup: () => ({
        threads: [
          {
            under: 'allow-the-addresses',
            comments: [
              { by: 'Tomás Rey', ago: '2d', text: 'People can read but not post. Why?' },
              {
                by: 'Dimas Pratama',
                ago: '2d',
                text: 'The address is not on the list. Ask your assistant to add it.',
              },
            ],
          },
        ],
      }),
      reviewers: () => ({
        threads: [
          {
            under: 'open-the-link',
            comments: [
              {
                by: 'Noor Haddad',
                ago: '1d',
                text: 'Google will not let me in from our chat app.',
              },
              { by: 'Dimas Pratama', ago: '1d', text: 'Open the link in your normal browser.' },
            ],
          },
        ],
      }),
      'self-hosting': () => ({
        threads: [
          {
            under: 'set-it-up',
            comments: [
              {
                by: 'Noor Haddad',
                ago: '5h',
                text: 'I closed the window. Can I see the token again?',
              },
              {
                by: 'Dimas Pratama',
                ago: '4h',
                text: 'No, it is shown once. Run setup again and let it make another.',
              },
            ],
          },
        ],
      }),
      themes: (markdown) => ({
        head: '<link rel="stylesheet" href="/theme-tokens.css">\n',
        underFirstCode: themePicker({ markdown, tokens, themes: THEMES }),
      }),
    },
  })
  files['theme-tokens.css'] = themeCss(tokens)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true })
    writeFileSync(join(dist, path), text)
  }
  console.log(`docs: ${PAGES.length} pages`)
} catch (error) {
  console.error(`The docs did not build. ${(error as Error).message}`)
  process.exit(1)
}
