const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HASH = /^[0-9a-f]{64}$/
const FORBIDDEN_NAME_CHARS = /['\\;]/

function hasControlChars(value: string): boolean {
  return [...value].some((ch) => {
    const code = ch.charCodeAt(0)
    return code < 0x20 || code === 0x7f
  })
}

export type ParsedArgs =
  | { command: 'create'; ownerName: string; remote: boolean }
  | { command: 'revoke'; id: string; remote: boolean }
  | { command: 'list'; remote: boolean }

export const USAGE = `Usage:
  bun run token create "<owner name>" [--remote]
  bun run token revoke <id> [--remote]
  bun run token list [--remote]`

export function validateOwnerName(name: string): string {
  const trimmed = name.trim()
  if (trimmed.length < 1 || trimmed.length > 60)
    throw new Error('Owner name must be 1 to 60 characters')
  if (FORBIDDEN_NAME_CHARS.test(trimmed) || hasControlChars(trimmed)) {
    throw new Error(
      'Owner name must not contain quotes, backslashes, semicolons or control characters',
    )
  }
  return trimmed
}

function validateId(id: string): string {
  if (!UUID.test(id)) throw new Error('Token id must be a UUID')
  return id
}

export function parseArgs(argv: string[]): ParsedArgs {
  const remote = argv.includes('--remote')
  const rest = argv.filter((a) => a !== '--remote')
  if (rest.some((a) => a.startsWith('--'))) throw new Error('Unknown flag')
  const [command, arg, ...extra] = rest
  if (extra.length > 0) throw new Error('Too many arguments')
  if (command === 'create') {
    if (arg === undefined) throw new Error('Missing owner name')
    return { command, ownerName: validateOwnerName(arg), remote }
  }
  if (command === 'revoke') {
    if (arg === undefined) throw new Error('Missing token id')
    return { command, id: validateId(arg), remote }
  }
  if (command === 'list') {
    if (arg !== undefined) throw new Error('Too many arguments')
    return { command, remote }
  }
  throw new Error('Unknown command')
}

export function buildCreateSql(row: {
  id: string
  ownerName: string
  hash: string
  createdAt: number
}): string {
  const id = validateId(row.id)
  const ownerName = validateOwnerName(row.ownerName)
  if (!HASH.test(row.hash)) throw new Error('Invalid hash')
  if (!Number.isSafeInteger(row.createdAt)) throw new Error('Invalid timestamp')
  return `INSERT INTO tokens (id, workspace_id, owner_name, hash, created_at) VALUES ('${id}', 'default', '${ownerName}', '${row.hash}', ${row.createdAt})`
}

export function buildRevokeSql(id: string, revokedAt: number): string {
  if (!Number.isSafeInteger(revokedAt)) throw new Error('Invalid timestamp')
  return `UPDATE tokens SET revoked_at = ${revokedAt} WHERE id = '${validateId(id)}' AND revoked_at IS NULL RETURNING id`
}

export function buildListSql(): string {
  return 'SELECT id, workspace_id, owner_name, created_at, revoked_at FROM tokens ORDER BY created_at'
}

export function countReturnedRows(output: string): number {
  const start = output.indexOf('[')
  let statements: unknown
  try {
    statements = JSON.parse(start < 0 ? output : output.slice(start))
  } catch {
    throw new Error('Could not read wrangler output')
  }
  if (!Array.isArray(statements)) throw new Error('Could not read wrangler output')
  let rows = 0
  for (const statement of statements) {
    if (statement?.success === false || !Array.isArray(statement?.results)) {
      throw new Error('Could not read wrangler output')
    }
    rows += statement.results.length
  }
  return rows
}
