import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ask } from './ask'
import type { Config } from './setup-config'
import { type Deps, runSetup, SetupError } from './setup-lib'

const api = join(import.meta.dirname, '..')

const deps: Deps = {
  ask,
  say: (text) => console.log(text),
  readFile: (name) => (existsSync(join(api, name)) ? readFileSync(join(api, name), 'utf8') : null),
  writeFile: (name, text) => writeFileSync(join(api, name), text),
  parseConfig: (text) => Bun.JSONC.parse(text) as Config,
  async run([command, ...args], { input, show = false, env } = {}) {
    const result = spawnSync(command, args, {
      cwd: api,
      encoding: 'utf8',
      input: show ? undefined : (input ?? ''),
      stdio: show ? 'inherit' : 'pipe',
      env: { ...process.env, ...env },
    })
    return {
      ok: result.status === 0,
      stdout: result.stdout ?? '',
      stderr: result.stderr || (result.error?.message ?? ''),
    }
  },
}

async function main() {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--dry-run')) {
    throw new SetupError('Usage: bun run setup [--dry-run]')
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new SetupError(
      'Setup asks questions, so run it in a terminal.\nThe steps to do by hand are in docs/self-hosting.md.',
    )
  }
  await runSetup(deps, { dryRun: args.includes('--dry-run') })
}

main().catch((e) => {
  console.error(e instanceof SetupError ? e.message : e)
  process.exit(1)
})
