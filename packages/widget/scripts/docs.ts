import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { buildDocs, PAGES } from './docs-lib'

const root = join(import.meta.dir, '../../..')
const dist = join(import.meta.dir, '../dist')

try {
  const files = buildDocs({
    pages: PAGES,
    read: (slug) => readFileSync(join(root, 'docs', `${slug}.md`), 'utf8'),
    exists: (path) => existsSync(join(root, path)),
  })
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true })
    writeFileSync(join(dist, path), text)
  }
  console.log(`docs: ${PAGES.length} pages`)
} catch (error) {
  console.error(`The docs did not build. ${(error as Error).message}`)
  process.exit(1)
}
