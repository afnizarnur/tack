import { spawnSync } from 'node:child_process'

export function d1(sql: string, remote: boolean, json = false): string {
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
