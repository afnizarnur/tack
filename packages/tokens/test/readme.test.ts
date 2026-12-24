import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { THEMES } from '../../widget/src/theme'

const section = readFileSync(join(import.meta.dir, '../../../docs/themes.md'), 'utf8')
const ink = JSON.parse(readFileSync(join(import.meta.dir, '../tokens/themes/ink.json'), 'utf8'))

test('the themes doc names every public token, and only real ones', () => {
  const named = new Set([...section.matchAll(/--tack-([\w-]+?)(?:-N)?`/g)].map(([, name]) => name))
  const real = new Set(
    Object.keys(ink.theme).map((name) => name.replace(/^(pin|person)(-text)?-\d$/, '$1$2')),
  )
  expect([...named].sort()).toEqual([...real].sort())
})

test('the themes doc names every theme', () => {
  for (const id of Object.keys(THEMES)) expect(section).toContain(`\`${id}\``)
})
