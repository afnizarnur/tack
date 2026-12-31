import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pageTags } from '@tack/shared/page-tags'
import { THEMES } from '../src/theme'
import { buildDocs, PAGES } from './docs-lib'
import { themeCss, themePicker } from './theme-picker'

const root = join(import.meta.dir, '../../..')
const dist = join(import.meta.dir, '../dist')
// The deploy script sets it. Without it, shared links have no picture in most chat apps.
const site = process.env.TACK_SITE

const HOME_TAGS = '<!-- page tags -->'
const HOME = {
  title: 'Comment on the prototype itself',
  summary:
    'Tack puts Figma-style comments on a live prototype through one script tag. Your AI assistant can read and resolve them.',
}

const PICTURES = Object.fromEntries(
  [
    'Afnizar Nur Ghifari',
    'Elon Tusk',
    'Gordon Ramsheep',
    'Katy Purry',
    'Saul Goodboy',
    'Tim Cookie',
  ].map((name) => {
    const file = name.startsWith('Afnizar') ? 'afnizar' : name.toLowerCase().replaceAll(' ', '-')
    return [name, `/people/${file}.webp`]
  }),
)

try {
  const tokens = readFileSync(join(root, 'packages/tokens/generated/tokens.css'), 'utf8')
  const files = buildDocs({
    pages: PAGES,
    read: (slug) => readFileSync(join(root, 'docs', `${slug}.md`), 'utf8'),
    exists: (path) => existsSync(join(root, path)),
    site,
    extras: {
      start: () => ({
        pictures: PICTURES,
        threads: [
          {
            under: 'from-nothing-to-a-first-comment',
            comments: [
              { by: 'Katy Purry', ago: '3h', text: 'How much of this is me? I have no thumbs.' },
              {
                by: 'Afnizar Nur Ghifari',
                ago: '3h',
                text: 'You copy and paste. Your assistant adds the script tag.',
              },
            ],
          },
        ],
        opening: {
          title: 'What brings you here?',
          links: [
            {
              to: 'start#from-nothing-to-a-first-comment',
              name: 'I want Tack on my prototype',
              text: 'Five steps to a first comment.',
            },
            {
              to: 'reviewers',
              name: 'I got a review link',
              text: 'How to comment. Takes a minute.',
            },
            {
              to: 'setup#connect-your-assistant',
              name: 'I have an invite',
              text: 'Accept it, then connect your assistant.',
            },
          ],
        },
      }),
      setup: () => ({
        pictures: PICTURES,
        threads: [
          {
            under: 'allow-the-addresses',
            comments: [
              {
                by: 'Tim Cookie',
                ago: '2d',
                text: 'People can read but not post. I did not touch anything. Why?',
              },
              {
                by: 'Afnizar Nur Ghifari',
                ago: '2d',
                text: 'The address is not on the list. Ask your assistant to add it.',
              },
            ],
          },
        ],
      }),
      reviewers: () => ({
        pictures: PICTURES,
        threads: [
          {
            under: 'open-the-link',
            comments: [
              {
                by: 'Elon Tusk',
                ago: '1d',
                text: 'Google will not let me in from our chat app. I am who I say I am.',
              },
              {
                by: 'Afnizar Nur Ghifari',
                ago: '1d',
                text: 'Open the link in your normal browser.',
              },
            ],
          },
        ],
      }),
      'self-hosting': () => ({
        pictures: PICTURES,
        threads: [
          {
            under: 'set-it-up',
            comments: [
              {
                by: 'Katy Purry',
                ago: '5h',
                text: 'I closed the window. With my paw. Can I see the token again?',
              },
              {
                by: 'Afnizar Nur Ghifari',
                ago: '4h',
                text: 'No, it is shown once. Run setup again and let it make another. Use fewer paws.',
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
  const home = readFileSync(join(dist, '../public/index.html'), 'utf8')
  if (!home.includes(HOME_TAGS)) throw new Error(`index.html needs ${HOME_TAGS} in its head`)
  files['index.html'] = home.replace(HOME_TAGS, pageTags({ ...HOME, site, path: '/' }))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true })
    writeFileSync(join(dist, path), text)
  }
  console.log(`docs: ${PAGES.length} pages`)
} catch (error) {
  console.error(`The docs did not build. ${(error as Error).message}`)
  process.exit(1)
}
