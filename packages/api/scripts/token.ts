import { spawnSync } from 'node:child_process'
import { newId, newToken, sha256Hex } from '../src/lib/ids'
import {
  buildCreateSql,
  buildListSql,
  buildRevokeSql,
  countReturnedRows,
  type ParsedArgs,
  parseArgs,
  USAGE,
} from './token-lib'

function d1(sql: string, remote: boolean, json = false): string {
  const args = [
    'wrangler',
    'd1',
    'execute',
    'DB',
    '--command',
    sql,
    ...(remote ? ['--remote', '-c', 'wrangler.deploy.jsonc'] : ['--local']),
  ]
  if (json) args.push('--json')
  const res = spawnSync('bunx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (res.status !== 0) {
    process.stderr.write(res.stderr)
    throw new Error('wrangler failed')
  }
  return res.stdout
}

async function main() {
  let args: ParsedArgs
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${USAGE}`)
    process.exit(1)
  }

  const database = args.remote ? 'remote' : 'local'

  if (args.command === 'create') {
    const id = newId()
    const token = newToken()
    d1(
      buildCreateSql({
        id,
        ownerName: args.ownerName,
        hash: await sha256Hex(token),
        createdAt: Date.now(),
      }),
      args.remote,
    )
    console.log(`database: ${database}`)
    console.log(`id: ${id}`)
    console.log(`owner: ${args.ownerName}`)
    console.log('token (shown once):')
    console.log(token)
  } else if (args.command === 'revoke') {
    const changed = countReturnedRows(d1(buildRevokeSql(args.id, Date.now()), args.remote, true))
    if (changed === 0) {
      console.error(`no active token with that id in the ${database} database`)
      process.exit(1)
    }
    console.log(`revoked ${args.id} in the ${database} database`)
  } else {
    const out = JSON.parse(d1(buildListSql(), args.remote, true)) as {
      results: {
        id: string
        workspace_id: string
        owner_name: string
        created_at: number
        revoked_at: number | null
      }[]
    }[]
    console.log(`database: ${database}`)
    for (const r of out[0]?.results ?? []) {
      const state = r.revoked_at === null ? 'active' : 'revoked'
      const space = r.workspace_id === 'default' ? '' : '  invited'
      console.log(
        `${r.id}  ${r.owner_name}  ${new Date(r.created_at).toISOString()}  ${state}${space}`,
      )
    }
  }
}

main().catch((e) => {
  console.error((e as Error).message)
  process.exit(1)
})
