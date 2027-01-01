import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { run } from '../src/run.js'

type Call = [command: string, args: string[], cwd: string | undefined]

const CHECKS: Call[] = [
  ['git', ['--version'], undefined],
  ['bun', ['--version'], undefined],
]
const CLONE: Call = [
  'git',
  ['clone', '--branch', 'main', 'https://github.com/afnizarnur/tack.git', 'tack'],
  undefined,
]
const INSTALL: Call = ['bun', ['install', '--frozen-lockfile'], 'tack']
const SETUP: Call = ['bun', ['run', 'setup'], 'tack']
const USAGE = 'bunx @afnizarnur/tack [--dry-run]'

/** Runs with fake commands. `codes` has the exit code of a command line that should not be 0. */
function start(
  args: string[] = [],
  { codes = {}, isTerminal = true, taken = false } = {} as {
    codes?: Record<string, number | null>
    isTerminal?: boolean
    taken?: boolean
  },
) {
  const calls: Call[] = []
  const said: string[] = []
  const code = run(args, {
    isTerminal,
    exists: (name) => taken && name === 'tack',
    exec(command, list, { cwd } = {}) {
      calls.push([command, list, cwd])
      const line = [command, ...list].join(' ')
      const hit = Object.keys(codes).find((start) => line.startsWith(start))
      return hit === undefined ? 0 : codes[hit]
    },
    say: (text) => said.push(text),
  })
  return { code, calls, output: said.join('\n') }
}

describe('run', () => {
  it('clones, installs and starts setup', () => {
    const { code, calls, output } = start()
    expect(calls).toEqual([...CHECKS, CLONE, INSTALL, SETUP])
    expect(code).toBe(0)
    expect(output).toContain('./tack')
    expect(output).toContain('Keep that folder')
  })

  it('passes --dry-run to setup', () => {
    expect(start(['--dry-run']).calls.at(-1)).toEqual([
      'bun',
      ['run', 'setup', '--dry-run'],
      'tack',
    ])
  })

  it.each([[['--help']], [['--dry-run', '--help']], [['--help', 'what']]])(
    'shows help for %p and starts nothing',
    (args) => {
      const { code, calls, output } = start(args, { isTerminal: false })
      expect(code).toBe(0)
      expect(calls).toEqual([])
      expect(output).toContain(USAGE)
    },
  )

  it('stops at an argument it does not know', () => {
    const { code, calls, output } = start(['my-tack'])
    expect(code).toBe(1)
    expect(calls).toEqual([])
    expect(output).toContain(USAGE)
  })

  it('needs a terminal, because setup asks questions', () => {
    const { code, calls, output } = start([], { isTerminal: false })
    expect(code).toBe(1)
    expect(calls).toEqual([])
    expect(output).toContain('terminal')
  })

  it.each([
    ['git', 'https://git-scm.com'],
    ['bun', 'https://bun.sh'],
  ])('says where to get %s when it is missing', (command, address) => {
    const { code, calls, output } = start([], { codes: { [`${command} --version`]: null } })
    expect(code).toBe(1)
    expect(calls).not.toContainEqual(CLONE)
    expect(output).toContain(address)
  })

  it('leaves a file or folder called tack alone', () => {
    const { code, calls, output } = start([], { taken: true })
    expect(code).toBe(1)
    expect(calls).not.toContainEqual(CLONE)
    expect(output).toContain('cd tack && bun install && bun run setup')
    expect(output).toContain('another folder')
  })

  it('stops when the download fails', () => {
    const { code, calls } = start([], { codes: { 'git clone': 128 } })
    expect(code).toBe(128)
    expect(calls).not.toContainEqual(INSTALL)
  })

  it('says how to go on when the install fails', () => {
    const { code, calls, output } = start([], { codes: { 'bun install': 1 } })
    expect(code).toBe(1)
    expect(calls).not.toContainEqual(SETUP)
    expect(output).toContain('cd tack && bun install && bun run setup')
  })

  it('says how to go on when setup stops, and keeps its exit code', () => {
    const { code, output } = start([], { codes: { 'bun run setup': 3 } })
    expect(code).toBe(3)
    expect(output).toContain('cd tack && bun run setup')
  })

  it.each(['git clone', 'bun install', 'bun run setup'])(
    'does not end well when "%s" is cut off',
    (line) => {
      expect(start([], { codes: { [line]: null } }).code).toBe(1)
    },
  )
})

it('has the same licence as the rest of Tack', () => {
  const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')
  expect(read('../LICENSE')).toBe(read('../../../LICENSE'))
})
