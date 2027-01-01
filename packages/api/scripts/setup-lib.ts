import { newId, newInviteCode, newToken, sha256Hex } from '../src/lib/ids'
import { adminLink, buildAdminLinkSql } from './admin-link-lib'
import {
  buildDeployConfig,
  type Config,
  currentDomain,
  DEPLOY_FILE,
  NEUTRAL_FILE,
  type Reviewers,
  sameConfig,
  validateClientId,
  validateClientSecret,
  validateDomain,
  validateEmail,
  validateName,
  validateResourceName,
  validateReviewers,
} from './setup-config'
import { buildCreateSql } from './token-lib'

export type RunOptions = { input?: string; show?: boolean; env?: Record<string, string> }
export type RunResult = { ok: boolean; stdout: string; stderr: string }

export type Deps = {
  run(command: string[], options?: RunOptions): Promise<RunResult>
  ask(question: string, options?: { hidden?: boolean }): Promise<string>
  say(text: string): void
  readFile(name: string): string | null
  writeFile(name: string, text: string): void
  parseConfig(text: string): Config
}

type Answers = {
  domain: string | null
  hostName: string
  contactEmail: string
  reviewers: Reviewers
}
type Target = { name: string; databaseName: string; databaseId: string | null }
type NewTarget = Target & { isRunning: boolean }
/** `command` is what the person ran, to say what to run again. */
export type Cloud = { deps: Deps; env: Record<string, string>; command: string }
type D1Row = { uuid: string; name: string }

export class SetupError extends Error {}

const SETUP = 'bun run setup'
export const rerun = (command: string) =>
  `It is safe to run "${command}" again. It keeps what is already done.`

const DEFAULT_NAME = 'tack'
export const DEPLOY_LOG = '.wrangler/setup-deploy.ndjson'
const SIGN_IN_SECRETS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const
const SECRETS = [...SIGN_IN_SECRETS, 'OWNER_EMAIL'] as const
const GOOGLE_CONSOLE = 'https://console.cloud.google.com/auth/overview'
const COUNT_TOKENS =
  "SELECT count(*) AS active FROM tokens WHERE workspace_id = 'default' AND revoked_at IS NULL"

async function askFor<T>(
  deps: Deps,
  question: string,
  validate: (input: string) => T,
  { fallback = '', hidden = false } = {},
): Promise<T> {
  const label = fallback ? `${question} [${fallback}]` : question
  for (;;) {
    const input = (await deps.ask(`${label}: `, { hidden })).trim() || fallback
    try {
      return validate(input)
    } catch (e) {
      deps.say((e as Error).message)
    }
  }
}

function confirm(deps: Deps, question: string, fallback: boolean): Promise<boolean> {
  return askFor(
    deps,
    `${question} (y/n)`,
    (input) => {
      if (/^y(es)?$/i.test(input)) return true
      if (/^no?$/i.test(input)) return false
      throw new Error('Type y or n.')
    },
    { fallback: fallback ? 'y' : 'n' },
  )
}

export function readConfig(deps: Deps, file: string): Config | null {
  const text = deps.readFile(file)
  if (text === null) return null
  try {
    return deps.parseConfig(text)
  } catch (e) {
    throw new SetupError(
      `packages/api/${file} is not valid JSON, so nothing was changed.\n${(e as Error).message}`,
    )
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

async function askAnswers(deps: Deps, existing: Config | null): Promise<Answers> {
  const domain = currentDomain(existing)
  deps.say(
    domain
      ? 'Where should Tack live? Press Enter to keep the domain, or type workers.dev for a free address.'
      : 'Where should Tack live? Type a domain that is on your Cloudflare account, such as\ntack.example.com, or press Enter for a free workers.dev address.',
  )
  const answers = {
    domain: await askFor(deps, 'Address', validateDomain, { fallback: domain ?? 'workers.dev' }),
    hostName: await askFor(deps, 'Your name, shown on the privacy page', validateName, {
      fallback: text(existing?.vars?.HOST_NAME),
    }),
    contactEmail: await askFor(deps, 'Contact email, shown on the privacy page', validateEmail, {
      fallback: text(existing?.vars?.CONTACT_EMAIL),
    }),
  }
  deps.say('\nHow should reviewers comment?')
  // A Tack from before this question uses Google. Enter must not open commenting on it.
  const usesGoogle = existing !== null && existing.vars?.REVIEWERS !== 'guests'
  return { ...answers, reviewers: await askReviewers(deps, usesGoogle ? '2' : '1') }
}

function askReviewers(deps: Deps, fallback: '1' | '2'): Promise<Reviewers> {
  deps.say(`  1. With just a name (nothing to set up)
  2. With Google sign-in (a few minutes in Google Cloud)`)
  return askFor(deps, 'Choose', validateReviewers, { fallback })
}

function wrangler(cloud: Cloud, args: string[], options: RunOptions = {}): Promise<RunResult> {
  return cloud.deps.run(['bunx', 'wrangler', ...args], { ...options, env: cloud.env })
}

function failure(cloud: Cloud, doing: string, result: RunResult, secret?: string): SetupError {
  const said = result.stderr.trim() || result.stdout.trim() || 'It gave no reason.'
  const shown = secret ? said.replaceAll(secret, '[hidden]') : said
  return new SetupError(`Could not ${doing}. Wrangler said:\n\n${shown}\n\n${rerun(cloud.command)}`)
}

export async function must(
  cloud: Cloud,
  doing: string,
  args: string[],
  input?: string,
): Promise<string> {
  const result = await wrangler(cloud, args, { input })
  if (!result.ok) throw failure(cloud, doing, result, input)
  return result.stdout
}

function parseList<T>(cloud: Cloud, doing: string, output: string): T[] {
  try {
    const list = JSON.parse(output.slice(Math.max(output.search(/^\[/m), 0)))
    if (Array.isArray(list)) return list
  } catch {}
  throw new SetupError(
    `Could not ${doing}: Wrangler's answer was not readable.\n\n${rerun(cloud.command)}`,
  )
}

async function findAccounts(deps: Deps): Promise<{ id: string; name: string }[] | null> {
  const result = await deps.run(['bunx', 'wrangler', 'whoami', '--json'])
  if (!result.ok) return null
  try {
    const who = JSON.parse(result.stdout.slice(result.stdout.indexOf('{')))
    return who.loggedIn === false ? null : (who.accounts ?? [])
  } catch {
    return null
  }
}

export async function logIn(deps: Deps, command = SETUP) {
  const accounts = await findAccounts(deps)
  if (accounts) return accounts
  deps.say('\nYou are not logged in to Cloudflare. A free account is enough.')
  if (await confirm(deps, 'Open the browser to log in?', true)) {
    await deps.run(['bunx', 'wrangler', 'login'], { show: true })
    const found = await findAccounts(deps)
    if (found) return found
  }
  throw new SetupError(
    `You are not logged in to Cloudflare, so nothing was changed there.\nRun "bunx wrangler login" in packages/api, then "${command}" again.`,
  )
}

export async function chooseAccount(
  deps: Deps,
  existing: Config | null,
): Promise<string | undefined> {
  const accounts = await logIn(deps)
  if (accounts.length < 2) return accounts[0]?.id ?? existing?.account_id
  deps.say('\nYour login can use more than one Cloudflare account:')
  for (const [i, account] of accounts.entries()) deps.say(`  ${i + 1}. ${account.name}`)
  const known = accounts.findIndex((account) => account.id === existing?.account_id)
  return askFor(
    deps,
    'Which one should hold Tack?',
    (input) => {
      const account = /^\d+$/.test(input) ? accounts[Number(input) - 1] : undefined
      if (!account) throw new Error(`Type a number from 1 to ${accounts.length}.`)
      return account.id
    },
    { fallback: known < 0 ? '' : String(known + 1) },
  )
}

export async function listDatabases(cloud: Cloud): Promise<D1Row[]> {
  const doing = 'list your databases'
  return parseList(cloud, doing, await must(cloud, doing, ['d1', 'list', '--json']))
}

async function workerExists(cloud: Cloud, name: string): Promise<boolean> {
  const result = await wrangler(cloud, ['secret', 'list', '--name', name])
  if (result.ok) return true
  if (/not found/i.test(result.stderr + result.stdout)) return false
  throw failure(cloud, `check for a Worker called "${name}"`, result)
}

export function knownTarget(existing: Config, databases: D1Row[]): Target {
  const bound = existing.d1_databases?.[0]
  const databaseName = bound?.database_name ?? DEFAULT_NAME
  const name = existing.name ?? DEFAULT_NAME
  if (!bound?.database_id) {
    const found = databases.find((database) => database.name === databaseName)
    return { name, databaseName, databaseId: found?.uuid ?? null }
  }
  if (!databases.some((database) => database.uuid === bound.database_id)) {
    throw new SetupError(
      `packages/api/${DEPLOY_FILE} points to a database that is not in this Cloudflare account, so nothing was changed.\nLog in to the account that has it, or move that file away to start a new Tack.`,
    )
  }
  return { name, databaseName, databaseId: bound.database_id }
}

async function newTarget(cloud: Cloud, databases: D1Row[]): Promise<NewTarget> {
  const { deps } = cloud
  let name = DEFAULT_NAME
  for (;;) {
    const database = databases.find((d) => d.name === name)
    const hasWorker = await workerExists(cloud, name)
    const target = { name, databaseName: name, databaseId: database?.uuid ?? null }
    if (!database && !hasWorker) return { ...target, isRunning: false }
    const found = [hasWorker && 'a Worker', database && 'a database'].filter(Boolean).join(' and ')
    deps.say(`\nYour Cloudflare account already has ${found} called "${name}".`)
    if (await confirm(deps, 'Is it an earlier copy of this Tack, to update?', false)) {
      return { ...target, isRunning: hasWorker }
    }
    name = await askFor(deps, 'Another name for this Tack', validateResourceName)
  }
}

function steps(target: Target, { domain, reviewers }: Answers, database: string): string {
  return [
    `  1. ${database}`,
    `  2. Save your settings in packages/api/${DEPLOY_FILE}, which git ignores.`,
    '  3. Create or update the tables in that database.',
    `  4. Build Tack and deploy it as the Worker "${target.name}" at ${domain ?? 'a workers.dev address'}.`,
    reviewers === 'guests'
      ? '  5. Let people with a review link comment by typing a name.'
      : '  5. Help you turn on Google sign-in, which you can skip for now.',
    '  6. Make a token for your assistant, if there is none yet.',
  ].join('\n')
}

async function createDatabase(cloud: Cloud, name: string): Promise<string> {
  const doing = `create the database "${name}"`
  const output = await must(cloud, doing, ['d1', 'create', name, '--update-config=false'])
  const id = /"database_id":\s*"([0-9a-f-]{36})"/.exec(output)?.[1]
  const found = id ?? (await listDatabases(cloud)).find((d) => d.name === name)?.uuid
  if (!found)
    throw new SetupError(`Could not find the new database "${name}".\n\n${rerun(cloud.command)}`)
  cloud.deps.say(`Created the database "${name}".`)
  return found
}

export function saveConfig(deps: Deps, existing: Config | null, config: Config) {
  if (sameConfig(existing, config)) return deps.say(`${DEPLOY_FILE} is already up to date.`)
  deps.writeFile(DEPLOY_FILE, `${JSON.stringify(config, null, 2)}\n`)
  deps.say(`Saved packages/api/${DEPLOY_FILE}.`)
}

export function workersDevAddress(log: string): string | null {
  for (const line of log.trim().split('\n').reverse()) {
    try {
      const entry = JSON.parse(line)
      if (entry.type !== 'deploy') continue
      const hit = entry.targets?.find((t: string) => /^https:\/\/[\w.-]+\.workers\.dev$/.test(t))
      return hit ?? null
    } catch {}
  }
  return null
}

function validateWorkersDev(input: string): string {
  const host = input
    .trim()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '')
  if (!/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host)) {
    throw new Error('It looks like https://tack.your-name.workers.dev.')
  }
  return `https://${host}`
}

export async function updateTables(cloud: Cloud) {
  const args = ['d1', 'migrations', 'apply', 'DB', '--remote', '-c', DEPLOY_FILE]
  await must(cloud, 'update the tables', args)
  cloud.deps.say('The tables are up to date.')
}

/** Returns the address, or null when Wrangler did not say which one it used. */
export async function deploy(cloud: Cloud, domain: string | null): Promise<string | null> {
  const { deps } = cloud
  deps.say('\nDeploying. Wrangler may ask you something here.\n')
  const result = await deps.run(['bun', 'run', 'deploy'], {
    show: true,
    env: { ...cloud.env, WRANGLER_OUTPUT_FILE_PATH: DEPLOY_LOG },
  })
  if (!result.ok) {
    const hint = domain
      ? `\nIf it could not find the zone, ${domain} is not on this Cloudflare account. Add the domain\nthere first, or run setup again and type workers.dev as the address.`
      : ''
    throw new SetupError(
      `The deploy did not finish. The reason is above.${hint}\n\n${rerun(cloud.command)}`,
    )
  }
  if (domain) return `https://${domain}`
  return workersDevAddress(deps.readFile(DEPLOY_LOG) ?? '')
}

function googleSteps(address: string): string {
  return `1. Open ${GOOGLE_CONSOLE}
   Create a project if you have none, press Get started and choose the External audience.
2. Under Clients, create a client of the type "Web application". Leave the JavaScript
   origins empty and add this redirect address:
     ${address}/auth/google/callback
3. Under Branding, add:
     Home page     ${address}
     Privacy page  ${address}/privacy
4. Under Audience, publish the app. Until then only the test users you list can sign in.`
}

async function putSecret(cloud: Cloud, name: string, value: string) {
  await must(cloud, `save ${name}`, ['secret', 'put', name, '-c', DEPLOY_FILE], value)
  cloud.deps.say(`Saved ${name}.`)
}

type GoogleState = 'ready' | 'no-owner' | 'missing'

/** Returns what is set up when it ends, also when that was done in an earlier run. */
async function setUpGoogle(
  cloud: Cloud,
  address: string,
  contactEmail: string,
): Promise<GoogleState> {
  const { deps } = cloud
  const doing = 'list the saved settings'
  const listed = await must(cloud, doing, ['secret', 'list', '-c', DEPLOY_FILE])
  const saved = parseList<{ name: string }>(cloud, doing, listed).map((secret) => secret.name)
  const isDone = SECRETS.every((name) => saved.includes(name))

  deps.say('\nGoogle sign-in lets people post. Reading comments works without it.')
  if (isDone) {
    deps.say(
      `It is already set up. Google needs this redirect address:\n  ${address}/auth/google/callback`,
    )
    if (!(await confirm(deps, 'Replace its settings?', false))) return 'ready'
  } else if (
    !(await confirm(deps, 'Set it up now? It takes a few minutes in Google Cloud', true))
  ) {
    deps.say('Skipped. Run "bun run setup" again when you want to add it.')
    return SIGN_IN_SECRETS.every((name) => saved.includes(name)) ? 'no-owner' : 'missing'
  }

  deps.say(`\n${googleSteps(address)}\n`)
  const clientId = await askFor(deps, 'Client ID', validateClientId)
  const secret = await askFor(deps, 'Client secret (hidden as you paste)', validateClientSecret, {
    hidden: true,
  })
  await putSecret(cloud, 'GOOGLE_CLIENT_ID', clientId)
  await putSecret(cloud, 'GOOGLE_CLIENT_SECRET', secret)

  if (
    saved.includes('OWNER_EMAIL') &&
    !(await confirm(deps, 'Change the owner email too?', false))
  ) {
    return 'ready'
  }
  deps.say('\nThe first person to sign in with the owner email can delete comments and see emails.')
  const owner = await askFor(deps, 'Owner email, a Google account', validateEmail, {
    fallback: contactEmail,
  })
  await putSecret(cloud, 'OWNER_EMAIL', owner)
  return 'ready'
}

async function runSql(cloud: Cloud, doing: string, sql: string) {
  const args = ['d1', 'execute', 'DB', '--remote', '-c', DEPLOY_FILE, '--json', '--command', sql]
  return parseList<{ results?: { active?: number }[] }>(
    cloud,
    doing,
    await must(cloud, doing, args),
  )
}

function tokenOwner(hostName: string): string {
  return hostName.replaceAll("'", '’').replace(/[\\;]/g, ' ')
}

async function makeToken(cloud: Cloud, hostName: string): Promise<string | null> {
  const { deps } = cloud
  const [counted] = await runSql(cloud, 'count the tokens', COUNT_TOKENS)
  const active = counted?.results?.[0]?.active ?? 0
  if (active > 0) {
    deps.say(`\nThis Tack already has ${active === 1 ? 'a token' : `${active} tokens`} that works.`)
    if (!(await confirm(deps, 'Make another?', false))) return null
  }
  const token = newToken()
  const row = { id: newId(), ownerName: tokenOwner(hostName), hash: await sha256Hex(token) }
  await runSql(cloud, 'make a token', buildCreateSql({ ...row, createdAt: Date.now() }))
  return token
}

async function makeAdminLink(cloud: Cloud, address: string): Promise<string> {
  const code = newInviteCode()
  const row = { id: newId(), hash: await sha256Hex(code), createdAt: Date.now() }
  await runSql(cloud, 'make a link to your admin page', buildAdminLinkSql(row))
  return adminLink(address, code)
}

const NOBODY =
  'Nobody can comment until you add Google sign-in or choose names. Run "bun run setup" again to do either.\n\n'

function closing(
  address: string,
  token: string | null,
  { link, canComment }: { link: string | null; canComment: boolean },
): string {
  const shown = token
    ? 'This has your token in it. It is shown only this once, so keep it somewhere safe.'
    : 'Put the token you already have in place of <token>.'
  const admin = link
    ? `Your admin page, with a link that works once, for 15 minutes:
${link}
For a new link, ask your assistant or run "bun run admin-link --remote".`
    : `See your prototypes at ${address}/admin`
  return `
Tack is running at ${address}
A new address can take a few minutes to open.

Connect it to Claude Code. ${shown}

claude mcp add --transport http tack ${address}/mcp --header "Authorization: Bearer ${token ?? '<token>'}"

Then add Tack to a prototype: docs/setup.md

${canComment ? '' : NOBODY}${admin}`
}

function dryRun(deps: Deps, existing: Config | null, answers: Answers) {
  const { domain } = answers
  const name = existing?.name ?? DEFAULT_NAME
  const databaseName = existing?.d1_databases?.[0]?.database_name ?? DEFAULT_NAME
  const address = domain ? `https://${domain}` : `https://${name}.<your-subdomain>.workers.dev`
  const database = `Use the Cloudflare database "${databaseName}", or create it if it is not there.`
  const google =
    answers.reviewers === 'guests'
      ? ''
      : `\nFor Google sign-in you would do this:\n\n${googleSteps(address)}\n`
  deps.say(`\nA real run would check your Cloudflare login, ask before going on, and then:
${steps({ name, databaseName, databaseId: null }, answers, database)}
${google}
This was a dry run. Nothing was changed, here or on Cloudflare.`)
}

export async function runSetup(deps: Deps, options: { dryRun: boolean }): Promise<void> {
  const base = readConfig(deps, NEUTRAL_FILE)
  if (!base) throw new SetupError(`packages/api/${NEUTRAL_FILE} is missing. Restore it from git.`)
  const existing = readConfig(deps, DEPLOY_FILE)
  deps.say('This sets up your own Tack on Cloudflare. You can stop at any time and run it again.\n')
  const answers = await askAnswers(deps, existing)
  if (options.dryRun) return dryRun(deps, existing, answers)

  const accountId = await chooseAccount(deps, existing)
  const cloud: Cloud = {
    deps,
    env: accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {},
    command: SETUP,
  }
  const databases = await listDatabases(cloud)
  const target: NewTarget = existing
    ? { ...knownTarget(existing, databases), isRunning: false }
    : await newTarget(cloud, databases)
  // Without its deploy file, nobody knew until now that this Tack is running already.
  if (target.isRunning && answers.reviewers === 'guests') {
    deps.say(`
That Tack may be using Google sign-in now. With just a name, anyone with a review link
can comment on it. How should reviewers comment?`)
    answers.reviewers = await askReviewers(deps, '2')
  }
  const database = `${target.databaseId ? 'Use' : 'Create'} the Cloudflare database "${target.databaseName}".`
  deps.say(`\nThis will:\n${steps(target, answers, database)}\n`)
  if (!(await confirm(deps, 'Go ahead?', true))) return deps.say('Stopped. Nothing was changed.')

  const databaseId = target.databaseId ?? (await createDatabase(cloud, target.databaseName))
  saveConfig(
    deps,
    existing,
    buildDeployConfig(base, existing, { ...answers, ...target, databaseId, accountId }),
  )
  await updateTables(cloud)
  const address =
    (await deploy(cloud, answers.domain)) ??
    (await askFor(deps, 'Paste the workers.dev address shown above', validateWorkersDev))
  const forGuests = answers.reviewers === 'guests'
  const google = forGuests ? null : await setUpGoogle(cloud, address, answers.contactEmail)
  // Before the token, because a failure after it would lose the only time the token is shown.
  const link = google === 'ready' ? null : await makeAdminLink(cloud, address)
  const token = await makeToken(cloud, answers.hostName)
  deps.say(closing(address, token, { link, canComment: google !== 'missing' }))
}
