import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { THEMES } from '../../widget/src/theme'

const readme = readFileSync(join(import.meta.dir, '../../../README.md'), 'utf8')
const section = readme.split('\n## Themes\n')[1]?.split('\n## ')[0] ?? ''
const ink = JSON.parse(readFileSync(join(import.meta.dir, '../tokens/themes/ink.json'), 'utf8'))

test('the README names every public token, and only real ones', () => {
  const named = new Set([...section.matchAll(/--tack-([\w-]+?)(?:-N)?`/g)].map(([, name]) => name))
  const real = new Set(
    Object.keys(ink.theme).map((name) => name.replace(/^(pin|person)(-text)?-\d$/, '$1$2')),
  )
  expect([...named].sort()).toEqual([...real].sort())
})

test('the README names every theme', () => {
  for (const id of Object.keys(THEMES)) expect(section).toContain(`\`${id}\``)
})
