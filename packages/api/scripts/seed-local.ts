import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { basename } from 'node:path'

const USAGE =
  'usage: bun scripts/seed-local.ts <wrangler config> <persist dir ending in .wrangler-state>'

const E2E_PROJECTS = 2000
const E2E_REVIEW_CODE = 'e2e-review-code1'

function fail(message: string): never {
  console.error(`${message}\n${USAGE}`)
  process.exit(1)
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

const INSERT_SQL = `with recursive n(i) as (select 0 union all select i + 1 from n where i < ${E2E_PROJECTS - 1}) insert or ignore into projects (id, workspace_id, name, key, review_code, allowed_origins, created_at) select 'e2e-project-' || i, 'default', 'E2E ' || i, 'pk_e2e_' || substr('000000000000000000000' || i, -21), '${E2E_REVIEW_CODE}', '[]', 0 from n`

// Has a saved address outside localhost, which the admin page needs for its links.
const ADMIN_SQL = `insert or ignore into projects (id, workspace_id, name, key, review_code, allowed_origins, created_at, address) values ('e2e-admin', 'default', 'Admin sample', 'pk_e2e_admin', '${E2E_REVIEW_CODE}', '["https://proto.example"]', 1, 'https://proto.example/checkout/')`

// Links that open the admin page, for the browser tests. Each works once.
const LINKS_SQL = Array.from({ length: 9 }, (_, i) => {
  const code = String(i).padStart(48, '0')
  const hash = new Bun.CryptoHasher('sha256').update(code).digest('hex')
  return `insert or ignore into admin_links (id, code_hash, created_at, expires_at) values ('e2e-link-${i}', '${hash}', 0, 4102444800000)`
}).join('; ')

function main() {
  const args = process.argv.slice(2)
  if (args.some((arg) => /remote/i.test(arg)))
    fail('seed-local only seeds a local database; remote is refused')
  if (args.length !== 2) fail('expected exactly two arguments')
  const [config, persistTo] = args
  if (args.some((arg) => arg.startsWith('-')))
    fail(`flags are not accepted here: ${args.join(' ')}`)
  if (basename(persistTo) !== '.wrangler-state') fail(`refusing to wipe ${persistTo}`)

  rmSync(persistTo, { recursive: true, force: true })
  const target = ['--local', '--config', config, '--persist-to', persistTo]
  wrangler(['d1', 'migrations', 'apply', 'DB', ...target])
  wrangler([
    'd1',
    'execute',
    'DB',
    ...target,
    '--command',
    `${INSERT_SQL}; ${ADMIN_SQL}; ${LINKS_SQL}`,
  ])
  console.log(`seeded ${E2E_PROJECTS} projects in ${persistTo}`)
}

try {
  main()
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
