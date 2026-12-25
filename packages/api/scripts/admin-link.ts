import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { newId, newInviteCode, sha256Hex } from '../src/lib/ids'
import { adminLink, buildAdminLinkSql } from './admin-link-lib'
import { d1 } from './d1'
import { type Config, currentDomain, DEPLOY_FILE } from './setup-config'
import { DEPLOY_LOG, workersDevAddress } from './setup-lib'

const read = (name: string): string | null => {
  const file = join(import.meta.dirname, '..', name)
  return existsSync(file) ? readFileSync(file, 'utf8') : null
}

function deployedAddress(): string | null {
  const text = read(DEPLOY_FILE)
  const domain = text === null ? null : currentDomain(Bun.JSONC.parse(text) as Config)
  return domain ? `https://${domain}` : workersDevAddress(read(DEPLOY_LOG) ?? '')
}

async function main() {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--remote')) {
    throw new Error('Usage: bun run admin-link [--remote]')
  }
  const remote = args.includes('--remote')
  const code = newInviteCode()
  const row = { id: newId(), hash: await sha256Hex(code), createdAt: Date.now() }
  d1(buildAdminLinkSql(row), remote)
  const address = remote ? deployedAddress() : 'http://localhost:8787'
  console.log(`database: ${remote ? 'remote' : 'local'}`)
  console.log('This link opens your admin page. It works once, for 15 minutes.')
  if (!address) console.log("Add this to the end of your Tack's address:")
  console.log(adminLink(address, code))
}

main().catch((e) => {
  console.error((e as Error).message)
  process.exit(1)
})
