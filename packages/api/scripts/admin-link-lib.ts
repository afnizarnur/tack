const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HASH = /^[0-9a-f]{64}$/

/** The same as ADMIN_LINK_MS in the Worker, which scripts cannot import. */
const LIFETIME_MS = 15 * 60 * 1000

export function buildAdminLinkSql(row: { id: string; hash: string; createdAt: number }): string {
  if (!UUID.test(row.id)) throw new Error('Invalid id')
  if (!HASH.test(row.hash)) throw new Error('Invalid hash')
  if (!Number.isSafeInteger(row.createdAt)) throw new Error('Invalid timestamp')
  return `INSERT INTO admin_links (id, code_hash, created_at, expires_at) VALUES ('${row.id}', '${row.hash}', ${row.createdAt}, ${row.createdAt + LIFETIME_MS})`
}

/** Without an address, only the part that goes after it. */
export const adminLink = (address: string | null, code: string): string =>
  `${address ?? ''}/admin/open/${code}`
