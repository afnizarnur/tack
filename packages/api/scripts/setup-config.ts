export const NEUTRAL_FILE = 'wrangler.jsonc'
export const DEPLOY_FILE = 'wrangler.deploy.jsonc'

type Route = string | { pattern: string; custom_domain?: boolean }
type Database = { binding?: string; database_name?: string; database_id?: string }

export type Config = {
  name?: string
  account_id?: string
  routes?: Route[]
  workers_dev?: boolean
  d1_databases?: Database[]
  ratelimits?: { name: string }[]
  vars?: Record<string, unknown>
  [key: string]: unknown
}

/** How people comment, saved as REVIEWERS. */
export type Reviewers = 'guests' | 'google'

export type Settings = {
  name: string
  accountId?: string
  databaseName: string
  databaseId: string
  domain: string | null
  hostName: string
  contactEmail: string
  reviewers: Reviewers
}

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const CLIENT_ID = /^[\w-]+\.apps\.googleusercontent\.com$/
const FROM_CODE = ['main', 'compatibility_date', 'compatibility_flags', 'assets']

function hasControlChars(value: string): boolean {
  return [...value].some((ch) => ch < ' ' || ch === '\u007f')
}

export function validateDomain(input: string): string | null {
  const value = input
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '')
  if (value === '' || value === 'workers.dev') return null
  if (value.endsWith('.workers.dev')) {
    throw new Error('Cloudflare picks the workers.dev address. Type workers.dev to use it.')
  }
  const labels = value.split('.')
  const valid =
    value.length <= 253 &&
    labels.length > 1 &&
    labels.every((label) => LABEL.test(label)) &&
    /[a-z]/.test(labels[labels.length - 1])
  if (!valid) throw new Error('Type only the domain, such as tack.example.com.')
  return value
}

export function validateName(input: string): string {
  const value = input.trim()
  if (value.length < 1 || value.length > 60) throw new Error('Use 1 to 60 characters.')
  if (hasControlChars(value)) throw new Error('Use plain text.')
  return value
}

export function validateEmail(input: string): string {
  const value = input.trim()
  if (value.length > 254 || !EMAIL.test(value) || hasControlChars(value)) {
    throw new Error('That does not look like an email address.')
  }
  return value
}

export function validateReviewers(input: string): Reviewers {
  const value = input.trim()
  if (value === '1') return 'guests'
  if (value === '2') return 'google'
  throw new Error('Type 1 or 2.')
}

export function validateResourceName(input: string): string {
  const value = input.trim()
  if (!LABEL.test(value)) throw new Error('Use lowercase letters, numbers and dashes.')
  return value
}

export function validateClientId(input: string): string {
  const value = input.trim()
  if (!CLIENT_ID.test(value)) throw new Error('It should end in .apps.googleusercontent.com.')
  return value
}

export function validateClientSecret(input: string): string {
  const value = input.trim()
  if (!value || /\s/.test(value)) throw new Error('Paste the whole client secret, without spaces.')
  return value
}

export function currentDomain(config: Config | null): string | null {
  const route = config?.routes?.[0]
  if (!route) return null
  return (typeof route === 'string' ? route : route.pattern).split('/')[0]
}

function placement(existing: Config | null, domain: string | null): Partial<Config> {
  if (existing && currentDomain(existing) === domain) {
    return { routes: existing.routes, workers_dev: existing.workers_dev ?? domain === null }
  }
  if (domain === null) return { routes: undefined, workers_dev: true }
  return { routes: [{ pattern: domain, custom_domain: true }], workers_dev: false }
}

function withNewLimits(base: Config, existing: Config | null) {
  const kept = existing?.ratelimits ?? []
  const added = (base.ratelimits ?? []).filter((limit) => !kept.some((k) => k.name === limit.name))
  return [...kept, ...added]
}

/** Adds what a new version of Tack brings, and keeps the settings that are there. */
export function withNewSettings(base: Config, existing: Config | null): Config {
  const fromCode = Object.fromEntries(
    FROM_CODE.filter((key) => base[key] !== undefined).map((key) => [key, base[key]]),
  )
  const [database, ...otherDatabases] = existing?.d1_databases ?? []
  return {
    ...base,
    ...existing,
    ...fromCode,
    ...placement(existing, currentDomain(existing)),
    d1_databases: [{ ...base.d1_databases?.[0], ...database }, ...otherDatabases],
    ratelimits: withNewLimits(base, existing),
  }
}

export function buildDeployConfig(
  base: Config,
  existing: Config | null,
  settings: Settings,
): Config {
  const config = withNewSettings(base, existing)
  const [database, ...otherDatabases] = config.d1_databases ?? []
  return {
    ...config,
    name: settings.name,
    account_id: settings.accountId ?? existing?.account_id,
    ...placement(existing, settings.domain),
    d1_databases: [
      {
        ...database,
        database_name: settings.databaseName,
        database_id: settings.databaseId,
      },
      ...otherDatabases,
    ],
    vars: {
      ...existing?.vars,
      HOST_NAME: settings.hostName,
      CONTACT_EMAIL: settings.contactEmail,
      REVIEWERS: settings.reviewers,
    },
  }
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (typeof value !== 'object' || value === null) return value
  const entries = Object.entries(value).filter(([, v]) => v !== undefined)
  return Object.fromEntries(
    entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)]),
  )
}

export function sameConfig(a: Config | null, b: Config): boolean {
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
}
