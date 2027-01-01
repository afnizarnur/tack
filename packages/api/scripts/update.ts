import { deps, start } from './setup-deps'
import { SetupError } from './setup-lib'
import { finishUpdate, startUpdate } from './update-lib'

start(async () => {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--finish')) throw new SetupError('Usage: bun run update')
  if (args.includes('--finish')) return finishUpdate(deps)
  // The second half has already said what went wrong.
  if (!(await startUpdate(deps))) process.exit(1)
})
