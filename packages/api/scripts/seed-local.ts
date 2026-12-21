import { spawnSync } from 'node:child_process'

const USAGE = 'usage: bun scripts/seed-local.ts <wrangler config> <persist dir>'

const PROJECT = {
  id: 'e2e-project',
  name: 'E2E',
  key: 'pk_e2e_000000000000000000000',
  reviewCode: 'e2e-review-code1',
}

function wrangler(args: string[]) {
  const res = spawnSync('bunx', ['wrangler', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
  })
  if (res.status !== 0) {
    process.stderr.write(res.stdout)
    process.stderr.write(res.stderr)
    throw new Error(`wrangler ${args[0]} ${args[1]} failed`)
  }
}

function main() {
  const args = process.argv.slice(2)
  if (args.includes('--remote')) {
    console.error('seed-local only seeds a local database; --remote is refused')
    process.exit(1)
  }
  const [config, persistTo] = args
  if (!config || !persistTo || args.length !== 2) {
    console.error(USAGE)
    process.exit(1)
  }
  const target = ['--local', '--config', config, '--persist-to', persistTo]
  wrangler(['d1', 'migrations', 'apply', 'DB', ...target])
  wrangler([
    'd1',
    'execute',
    'DB',
    ...target,
    '--command',
    `insert or ignore into projects (id, workspace_id, name, key, review_code, allowed_origins, created_at) values ('${PROJECT.id}', 'default', '${PROJECT.name}', '${PROJECT.key}', '${PROJECT.reviewCode}', '[]', 0)`,
  ])
  console.log(`seeded ${PROJECT.key} in ${persistTo}`)
}

try {
  main()
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
