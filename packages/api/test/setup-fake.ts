import { type Config, DEPLOY_FILE } from '../scripts/setup-config'
import { type Deps, type RunOptions, runSetup } from '../scripts/setup-lib'
import { finishUpdate, startUpdate } from '../scripts/update-lib'
import neutral from '../wrangler.jsonc?raw'

export const CLIENT_ID = '123-abc.apps.googleusercontent.com'
export const CLIENT_SECRET = 'GOCSPX-very-secret-value'
export const DATABASE_ID = '11111111-2222-4333-8444-555555555555'
export const DEPLOY_LOG = '.wrangler/setup-deploy.ndjson'

export const parse = (text: string): Config => JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''))
export const base = parse(neutral)

export type Call = { command: string; options: RunOptions }

export function cloudflare(state: { loggedIn?: boolean; files?: Record<string, string> } = {}) {
  const files: Record<string, string> = { 'wrangler.jsonc': neutral, ...state.files }
  const calls: Call[] = []
  const said: string[] = []
  const world = {
    files,
    calls,
    said,
    loggedIn: state.loggedIn ?? true,
    accounts: [{ id: 'acc-1', name: 'Ana' }],
    databases: [] as { uuid: string; name: string }[],
    workers: new Map<string, Map<string, string>>(),
    tokens: [] as string[],
    links: [] as string[],
    failOn: null as string | null,
    failWith: 'the API is down',
    branch: 'main',
    changed: '',
    answers: [] as string[],
  }
  const ok = (stdout = '') => ({ ok: true, stdout, stderr: '' })
  const bad = (stderr: string) => ({ ok: false, stdout: '', stderr })
  const config = () => parse(files[DEPLOY_FILE])

  function answer(command: string, options: RunOptions) {
    if (world.failOn && command.includes(world.failOn)) return bad(world.failWith)
    if (command === 'bun run deploy') {
      const name = config().name as string
      if (!world.workers.has(name)) world.workers.set(name, new Map())
      const targets = config().workers_dev ? [`https://${name}.ana.workers.dev`] : []
      files[DEPLOY_LOG] =
        `${files[DEPLOY_LOG] ?? ''}${JSON.stringify({ type: 'deploy', targets })}\n`
      return ok()
    }
    if (command.startsWith('git rev-parse')) return ok(`${world.branch}\n`)
    if (command.startsWith('git status')) return ok(world.changed)
    if (command.startsWith('git fetch')) return ok()
    if (command.startsWith('git pull') || command.startsWith('bun install')) return ok()
    if (command.startsWith('bun scripts/update.ts')) return ok()
    const args = command.replace('bunx wrangler ', '').split(' ')
    if (args[0] === 'whoami') {
      return world.loggedIn
        ? ok(JSON.stringify({ loggedIn: true, accounts: world.accounts }))
        : bad('')
    }
    if (args[0] === 'login') {
      world.loggedIn = true
      return ok()
    }
    if (command.includes('d1 list')) return ok(JSON.stringify(world.databases))
    if (command.includes('d1 create')) {
      world.databases.push({ uuid: DATABASE_ID, name: args[2] })
      return ok(`Created\n{ "database_id": "${DATABASE_ID}" }`)
    }
    if (command.includes('d1 migrations apply')) return ok()
    if (command.includes('secret list')) {
      const named = args.indexOf('--name')
      const worker = world.workers.get(named < 0 ? (config().name as string) : args[named + 1])
      if (!worker) return bad('Worker "tack" not found.')
      return ok(JSON.stringify([...worker.keys()].map((name) => ({ name, type: 'secret_text' }))))
    }
    if (command.includes('secret put')) {
      world.workers.get(config().name as string)?.set(args[2], options.input ?? '')
      return ok()
    }
    if (command.includes('SELECT count')) {
      return ok(JSON.stringify([{ results: [{ active: world.tokens.length }], success: true }]))
    }
    if (command.includes('INSERT INTO tokens')) {
      world.tokens.push(/'([0-9a-f]{64})'/.exec(command)?.[1] ?? '')
      return ok(JSON.stringify([{ results: [], success: true }]))
    }
    if (command.includes('INSERT INTO admin_links')) {
      world.links.push(/'([0-9a-f]{64})'/.exec(command)?.[1] ?? '')
      return ok(JSON.stringify([{ results: [], success: true }]))
    }
    throw new Error(`unexpected command: ${command}`)
  }

  const deps: Deps = {
    async run(command, options = {}) {
      calls.push({ command: command.join(' '), options })
      return answer(command.join(' '), options)
    },
    async ask(question) {
      said.push(question)
      const next = world.answers.shift()
      if (next === undefined) throw new Error(`no answer for: ${question}`)
      return next
    },
    say: (text) => void said.push(text),
    readFile: (name) => files[name] ?? null,
    writeFile: (name, text) => {
      files[name] = text
    },
    parseConfig: parse,
  }
  const run = (answers: string[], dryRun = false) => {
    world.answers = [...answers]
    said.length = 0
    calls.length = 0
    return runSetup(deps, { dryRun })
  }
  /** Both halves of an update, which really run one after the other in two processes. */
  const update = async (answers: string[] = []) => {
    world.answers = [...answers]
    said.length = 0
    calls.length = 0
    if (await startUpdate(deps)) await finishUpdate(deps)
  }
  return { files, calls, world, run, update, output: () => said.join('\n') }
}

export const commands = (calls: Call[]) => calls.map((call) => call.command)
export const changes = (calls: Call[]) =>
  commands(calls).filter((command) => !/whoami|d1 list|secret list|SELECT count/.test(command))
