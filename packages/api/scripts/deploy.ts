import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { askGitHub } from '../src/services/stars'
import { type Config, currentDomain, DEPLOY_FILE } from './setup-config'
import { DESCRIBE, versionArgs } from './version'

const api = join(import.meta.dirname, '..')

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function run(command: string, args: string[], env = process.env) {
  const { status } = spawnSync(command, args, { cwd: api, stdio: 'inherit', env })
  if (status !== 0) process.exit(status ?? 1)
}

const args = process.argv.slice(2)
if (args.some((arg) => arg !== '--dry-run')) fail('deploy only accepts --dry-run')
if (!existsSync(join(api, DEPLOY_FILE))) {
  fail(`packages/api/${DEPLOY_FILE} is missing, so there is nowhere to deploy to.
Run "bun run setup" from the repository root. It makes the file and deploys for you.
The manual steps are in docs/self-hosting.md.`)
}
// Shared links need the full address of their picture. Cloudflare picks a workers.dev address, so
// that one is not known here.
const domain = currentDomain(
  Bun.JSONC.parse(readFileSync(join(api, DEPLOY_FILE), 'utf8')) as Config,
)
run('bun', ['run', '--cwd', '../widget', 'build'], {
  ...process.env,
  ...(domain && { TACK_SITE: `https://${domain}` }),
})
const described = spawnSync('git', DESCRIBE, { cwd: api, encoding: 'utf8' }).stdout ?? ''
const stars = await askGitHub()
const starArgs = stars === null ? [] : ['--var', `TACK_STARS:${stars}`]
run('bunx', [
  'wrangler',
  'deploy',
  '-c',
  DEPLOY_FILE,
  ...versionArgs(described),
  ...starArgs,
  ...args,
])
