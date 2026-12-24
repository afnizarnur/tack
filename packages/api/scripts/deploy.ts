import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DEPLOY_FILE } from './setup-config'

const api = join(import.meta.dirname, '..')

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function run(command: string, args: string[]) {
  const { status } = spawnSync(command, args, { cwd: api, stdio: 'inherit' })
  if (status !== 0) process.exit(status ?? 1)
}

const args = process.argv.slice(2)
if (args.some((arg) => arg !== '--dry-run')) fail('deploy only accepts --dry-run')
if (!existsSync(join(api, DEPLOY_FILE))) {
  fail(`packages/api/${DEPLOY_FILE} is missing, so there is nowhere to deploy to.
Run "bun run setup" from the repository root. It makes the file and deploys for you.
The manual steps are in docs/self-hosting.md.`)
}
run('bun', ['run', '--cwd', '../widget', 'build'])
run('bunx', ['wrangler', 'deploy', '-c', DEPLOY_FILE, ...args])
