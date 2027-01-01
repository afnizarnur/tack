import {
  type Config,
  currentDomain,
  DEPLOY_FILE,
  NEUTRAL_FILE,
  withNewSettings,
} from './setup-config'
import {
  type Cloud,
  chooseAccount,
  type Deps,
  deploy,
  knownTarget,
  listDatabases,
  logIn,
  readConfig,
  rerun,
  SetupError,
  saveConfig,
  updateTables,
} from './setup-lib'

const UPDATE = 'bun run update'
const NEWS = 'https://github.com/afnizarnur/tack/releases'

function settings(deps: Deps): Config {
  const existing = readConfig(deps, DEPLOY_FILE)
  if (existing?.d1_databases?.[0]?.database_id) return existing
  throw new SetupError(
    'This Tack is not set up yet, so there is nothing to update. Run "bun run setup".',
  )
}

async function checkFolder(deps: Deps) {
  const branch = await deps.run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'])
  if (!branch.ok) {
    throw new SetupError(
      'Updating needs Git, and a Tack folder that was downloaded with it. Nothing was changed.',
    )
  }
  const name = branch.stdout.trim()
  if (name !== 'main') {
    throw new SetupError(
      `This folder is on "${name}" and not on "main", so nothing was changed.\nRun "git switch main", then "${UPDATE}" again.`,
    )
  }
  const changed = await deps.run(['git', 'status', '--porcelain', '--untracked-files=no'])
  if (!changed.ok || changed.stdout.trim()) {
    throw new SetupError(
      `Some of Tack's own files were edited here, so nothing was changed:\n\n${changed.stdout.trimEnd()}\n\nKeep a copy of your edits somewhere else and undo them, then run "${UPDATE}" again.`,
    )
  }
}

/** Gets the new version. The rest runs as a new process, so that it is the new version's code. */
export async function startUpdate(deps: Deps): Promise<boolean> {
  settings(deps)
  await checkFolder(deps)
  deps.say('Getting the newest Tack\n')
  const pulled = await deps.run(['git', 'pull', '--ff-only', 'origin', 'main'], { show: true })
  if (!pulled.ok) {
    throw new SetupError(
      `\nCould not get the newest Tack. The reason is above.\n\n${rerun(UPDATE)}`,
    )
  }
  // For the version this Tack says it has. Without new tags it only says an older one.
  await deps.run(['git', 'fetch', '--tags', 'origin'])
  const installed = await deps.run(['bun', 'install', '--frozen-lockfile'], { show: true })
  if (!installed.ok) {
    throw new SetupError(`\nThe install did not finish. The reason is above.\n\n${rerun(UPDATE)}`)
  }
  return (await deps.run(['bun', 'scripts/update.ts', '--finish'], { show: true })).ok
}

async function findAccount(deps: Deps, existing: Config): Promise<string | undefined> {
  const saved = existing.account_id
  if (!saved) return chooseAccount(deps, existing)
  const accounts = await logIn(deps, UPDATE)
  if (accounts.length === 0 || accounts.some((account) => account.id === saved)) return saved
  throw new SetupError(
    `Your Cloudflare login cannot use the account this Tack is in, so nothing was changed there.\nRun "bunx wrangler login" in packages/api with the right account, then "${UPDATE}" again.`,
  )
}

/** Brings the version in this folder live. */
export async function finishUpdate(deps: Deps): Promise<void> {
  const existing = settings(deps)
  const base = readConfig(deps, NEUTRAL_FILE)
  if (!base) throw new SetupError(`packages/api/${NEUTRAL_FILE} is missing. Restore it from git.`)
  const accountId = await findAccount(deps, existing)
  const cloud: Cloud = {
    deps,
    env: accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {},
    command: UPDATE,
  }
  knownTarget(existing, await listDatabases(cloud))
  saveConfig(deps, existing, withNewSettings(base, existing))
  await updateTables(cloud)
  const address = await deploy(cloud, currentDomain(existing))
  deps.say(`\nThe newest Tack is live${address ? ` at ${address}` : ''}\nWhat is new: ${NEWS}`)
}
