import { spawnSync } from 'node:child_process'
import { newId, newToken, sha256Hex } from '../src/lib/ids'
import { buildCreateSql, buildListSql, buildRevokeSql, parseArgs, USAGE } from './token-lib'

function d1(sql: string, remote: boolean, json = false): string {
  const args = ['wrangler', 'd1', 'execute', 'stet', '--command', sql, remote ? '--remote' : '--local']
  if (json) args.push('--json')
  const res = spawnSync('bunx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (res.status !== 0) {
    process.stderr.write(res.stderr)
    throw new Error('wrangler failed')
  }
  return res.stdout
}

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${USAGE}`)
    process.exit(1)
  }

  if (args.command === 'create') {
    const id = newId()
    const token = newToken()
    d1(buildCreateSql({ id, ownerName: args.ownerName, hash: await sha256Hex(token), createdAt: Date.now() }), args.remote)
    console.log(`id: ${id}`)
    console.log(`owner: ${args.ownerName}`)
    console.log('token (shown once):')
    console.log(token)
  } else if (args.command === 'revoke') {
    d1(buildRevokeSql(args.id, Date.now()), args.remote)
    console.log(`revoked ${args.id}`)
  } else {
    const out = JSON.parse(d1(buildListSql(), args.remote, true)) as {
      results: { id: string; owner_name: string; created_at: number; revoked_at: number | null }[]
    }[]
    for (const r of out[0]?.results ?? []) {
      const state = r.revoked_at === null ? 'active' : 'revoked'
      console.log(`${r.id}  ${r.owner_name}  ${new Date(r.created_at).toISOString()}  ${state}`)
    }
  }
}

main().catch((e) => {
  console.error((e as Error).message)
  process.exit(1)
})
