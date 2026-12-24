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
