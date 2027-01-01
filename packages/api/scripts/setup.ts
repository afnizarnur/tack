import { deps, start } from './setup-deps'
import { runSetup, SetupError } from './setup-lib'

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

start(main)
