import { describe, expect, it } from 'vitest'
import {
  buildDeployConfig,
  type Config,
  currentDomain,
  DEPLOY_FILE,
  sameConfig,
  validateDomain,
  validateEmail,
  validateName,
} from '../scripts/setup-config'
import { type Deps, type RunOptions, runSetup, workersDevAddress } from '../scripts/setup-lib'
import { sha256Hex } from '../src/lib/ids'
import neutral from '../wrangler.jsonc?raw'

const CLIENT_ID = '123-abc.apps.googleusercontent.com'
const CLIENT_SECRET = 'GOCSPX-very-secret-value'
const DATABASE_ID = '11111111-2222-4333-8444-555555555555'
const DEPLOY_LOG = '.wrangler/setup-deploy.ndjson'
const TOKEN = /tack_[\w-]{43}/

const parse = (text: string): Config => JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''))
const base = parse(neutral)

type Call = { command: string; options: RunOptions }

function cloudflare(state: { loggedIn?: boolean; files?: Record<string, string> } = {}) {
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
  return { files, calls, world, run, output: () => said.join('\n') }
}

const WHO = ['tack.example.com', 'Ana Díaz', 'ana@example.com']
const DETAILS = [...WHO, '2']
const GUESTS = [...WHO, '1', 'y']
const GOOGLE = ['y', CLIENT_ID, CLIENT_SECRET, '']
const FRESH = [...DETAILS, 'y', ...GOOGLE]
const KEEP = ['', '', '', '']

const ADMIN_LINK = /https:\/\/[\w.-]+\/admin\/open\/([0-9a-f]{48})/

const commands = (calls: Call[]) => calls.map((call) => call.command)
const changes = (calls: Call[]) =>
  commands(calls).filter((command) => !/whoami|d1 list|secret list|SELECT count/.test(command))

describe('setup, first run', () => {
  it('makes the database, file, tables, Worker, sign-in and token, in that order', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    expect(changes(cf.calls).map((c) => c.replace('bunx wrangler ', '').slice(0, 24))).toEqual([
      'd1 create tack --update-',
      'd1 migrations apply DB -',
      'bun run deploy',
      'secret put GOOGLE_CLIENT',
      'secret put GOOGLE_CLIENT',
      'secret put OWNER_EMAIL -',
      'd1 execute DB --remote -',
    ])
    expect(parse(cf.files[DEPLOY_FILE])).toMatchObject({
      name: 'tack',
      account_id: 'acc-1',
      routes: [{ pattern: 'tack.example.com', custom_domain: true }],
      workers_dev: false,
      d1_databases: [{ binding: 'DB', database_name: 'tack', database_id: DATABASE_ID }],
      vars: { HOST_NAME: 'Ana Díaz', CONTACT_EMAIL: 'ana@example.com' },
    })
    expect(cf.world.workers.get('tack')?.get('OWNER_EMAIL')).toBe('ana@example.com')
  })

  it('says what it will do and changes nothing when the answer is no', async () => {
    const cf = cloudflare()
    await cf.run([...DETAILS, 'n'])
    expect(changes(cf.calls)).toEqual([])
    expect(cf.files[DEPLOY_FILE]).toBeUndefined()
    expect(cf.output()).toContain('Create the Cloudflare database "tack"')
    expect(cf.output()).toContain('Nothing was changed')
  })

  it('shows the addresses Google needs and ends with a working token', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    const output = cf.output()
    expect(output).toContain('https://tack.example.com/auth/google/callback')
    expect(output).toContain('https://tack.example.com/privacy')
    expect(output).toContain('https://console.cloud.google.com/auth/')
    expect(output).toContain(
      'claude mcp add --transport http tack https://tack.example.com/mcp --header "Authorization: Bearer tack_',
    )
    const token = TOKEN.exec(output)?.[0] ?? ''
    expect(cf.world.tokens).toEqual([await sha256Hex(token)])
  })

  it('passes secrets through stdin only', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    const token = TOKEN.exec(cf.output())?.[0] ?? ''
    const args = commands(cf.calls).join('\n')
    const files = Object.values(cf.files).join('\n')
    for (const secret of [CLIENT_ID, CLIENT_SECRET]) {
      expect(args).not.toContain(secret)
      expect(cf.output()).not.toContain(secret)
      expect(files).not.toContain(secret)
      expect(cf.calls.filter((call) => call.options.input === secret)).toHaveLength(1)
    }
    expect(args).not.toContain(token)
    expect(files).not.toContain(token)
  })

  it('reads the workers.dev address after the deploy, and Google can wait', async () => {
    const cf = cloudflare()
    await cf.run(['', 'Ana', 'ana@example.com', '2', 'y', 'n'])
    expect(parse(cf.files[DEPLOY_FILE])).toMatchObject({ workers_dev: true })
    expect(parse(cf.files[DEPLOY_FILE]).routes).toBeUndefined()
    expect(cf.output()).toContain('https://tack.ana.workers.dev/mcp')
    expect(changes(cf.calls).join()).not.toContain('secret put')
  })

  it('ends with the admin page, and with a link to it when Google was skipped', async () => {
    const withGoogle = cloudflare()
    await withGoogle.run(FRESH)
    expect(withGoogle.output()).toContain('See your prototypes at https://tack.example.com/admin')
    expect(withGoogle.world.links).toEqual([])

    const skipped = cloudflare()
    await skipped.run(['', 'Ana', 'ana@example.com', '2', 'y', 'n'])
    expect(skipped.output()).toContain(
      'Nobody can comment until you add Google sign-in or choose names. Run "bun run setup" again to do either.',
    )
    expect(skipped.output()).toMatch(ADMIN_LINK)
    expect(skipped.output()).not.toContain('See your prototypes at')
  })

  it('asks again after a bad answer', async () => {
    const cf = cloudflare()
    await cf.run(['http//nope', 'tack.example.com', '', 'Ana', 'nope', 'ana@example.com', '2', 'n'])
    expect(cf.output()).toContain('Type only the domain')
    expect(cf.output()).toContain('does not look like an email')
  })

  it('does not take over a Worker without asking, and offers another name', async () => {
    const cf = cloudflare()
    cf.world.workers.set('tack', new Map())
    await cf.run([...DETAILS, '', 'tack-two', 'y', 'n'])
    expect(cf.output()).toContain('already has a Worker called "tack"')
    expect(parse(cf.files[DEPLOY_FILE])).toMatchObject({
      name: 'tack-two',
      d1_databases: [{ database_name: 'tack-two' }],
    })
  })

  it('uses a database that is already there', async () => {
    const cf = cloudflare()
    cf.world.databases.push({ uuid: DATABASE_ID, name: 'tack' })
    await cf.run([...DETAILS, 'y', 'y', 'n'])
    expect(commands(cf.calls).join()).not.toContain('d1 create')
    expect(parse(cf.files[DEPLOY_FILE]).d1_databases?.[0].database_id).toBe(DATABASE_ID)
  })

  it('asks which account to use and sends every command there', async () => {
    const cf = cloudflare()
    cf.world.accounts.push({ id: 'acc-2', name: 'Work' })
    await cf.run([...DETAILS, '2', 'y', 'n'])
    expect(parse(cf.files[DEPLOY_FILE]).account_id).toBe('acc-2')
    const after = cf.calls.filter((call) => !call.command.includes('whoami'))
    expect(after.every((call) => call.options.env?.CLOUDFLARE_ACCOUNT_ID === 'acc-2')).toBe(true)
  })
})

describe('setup, run again', () => {
  it('keeps the answers, database, sign-in and token', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    const file = cf.files[DEPLOY_FILE]
    const secrets = new Map(cf.world.workers.get('tack'))
    await cf.run([...KEEP, 'y', '', ''])
    expect(cf.files[DEPLOY_FILE]).toBe(file)
    expect(changes(cf.calls).map((c) => c.replace('bunx wrangler ', '').slice(0, 21))).toEqual([
      'd1 migrations apply D',
      'bun run deploy',
    ])
    expect(cf.world.workers.get('tack')).toEqual(secrets)
    expect(cf.world.tokens).toHaveLength(1)
    expect(cf.output()).toContain('already has a token')
    expect(cf.output()).toContain('Bearer <token>')
  })

  it.each([
    ['the sign-in settings are kept', ['']],
    ['only the owner email is kept', ['y', CLIENT_ID, CLIENT_SECRET, '']],
  ])('knows the admin page works when %s', async (_, google) => {
    const cf = cloudflare()
    await cf.run(FRESH)
    await cf.run([...KEEP, 'y', ...google, ''])
    expect(cf.output()).toContain('See your prototypes at https://tack.example.com/admin')
    expect(cf.world.links).toEqual([])
  })

  it('gives a link when only the owner email is missing, and does not say nobody can comment', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    cf.world.workers.get('tack')?.delete('OWNER_EMAIL')
    await cf.run([...KEEP, 'y', 'n', ''])
    expect(cf.output()).toMatch(ADMIN_LINK)
    expect(cf.output()).not.toContain('Nobody can comment')
  })

  it('makes a second token only when asked', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    await cf.run([...KEEP, 'y', '', 'y'])
    expect(cf.world.tokens).toHaveLength(2)
  })

  it('adds Google sign-in later', async () => {
    const cf = cloudflare()
    await cf.run([...DETAILS, 'y', 'n'])
    await cf.run([...KEEP, 'y', ...GOOGLE, 'n'])
    expect(cf.world.workers.get('tack')?.get('GOOGLE_CLIENT_SECRET')).toBe(CLIENT_SECRET)
  })

  it('refuses a deploy file from another account instead of starting an empty database', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    cf.world.databases.length = 0
    await expect(cf.run(KEEP)).rejects.toThrow('not in this Cloudflare account')
    expect(changes(cf.calls)).toEqual([])
  })
})

describe('setup, how reviewers comment', () => {
  const reviewers = (cf: ReturnType<typeof cloudflare>) =>
    parse(cf.files[DEPLOY_FILE]).vars?.REVIEWERS

  it('uses names on a new Tack when you press Enter, and leaves Google out', async () => {
    const cf = cloudflare()
    await cf.run([...WHO, '', 'y'])
    expect(reviewers(cf)).toBe('guests')
    expect(changes(cf.calls).join()).not.toContain('secret put')
    expect(cf.output()).not.toContain('console.cloud.google.com')
    expect(cf.output()).toContain('Let people with a review link comment by typing a name.')
  })

  it('ends with a link to the admin page and a token', async () => {
    const cf = cloudflare()
    await cf.run(GUESTS)
    const [link, code] = ADMIN_LINK.exec(cf.output()) ?? []
    expect(link).toBe(`https://tack.example.com/admin/open/${code}`)
    expect(cf.world.links).toEqual([await sha256Hex(code)])
    expect(commands(cf.calls).join()).not.toContain(code)
    expect(cf.output()).toContain('bun run admin-link --remote')
    expect(cf.output()).not.toContain('Nobody can comment')
    expect(cf.world.tokens).toHaveLength(1)
  })

  it('uses Google when asked', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    expect(reviewers(cf)).toBe('google')
    expect(cf.output()).toContain('Help you turn on Google sign-in')
  })

  it('asks again after another answer', async () => {
    const cf = cloudflare()
    await cf.run([...WHO, '3', '1', 'y'])
    expect(cf.output()).toContain('Type 1 or 2.')
    expect(reviewers(cf)).toBe('guests')
  })

  it('keeps Google on a Tack from before the question', async () => {
    const cf = cloudflare()
    await cf.run(FRESH)
    const { vars, ...rest } = parse(cf.files[DEPLOY_FILE])
    const { REVIEWERS: _, ...before } = vars ?? {}
    cf.files[DEPLOY_FILE] = JSON.stringify({ ...rest, vars: before })
    await cf.run([...KEEP, 'y', '', ''])
    expect(reviewers(cf)).toBe('google')
  })

  it('keeps names when run again', async () => {
    const cf = cloudflare()
    await cf.run(GUESTS)
    await cf.run([...KEEP, 'y', ''])
    expect(reviewers(cf)).toBe('guests')
  })

  it('switches both ways, and leaves saved Google settings alone', async () => {
    const cf = cloudflare()
    await cf.run(GUESTS)
    await cf.run(['', '', '', '2', 'y', ...GOOGLE, ''])
    expect(reviewers(cf)).toBe('google')
    expect(cf.world.workers.get('tack')?.size).toBe(3)
    await cf.run(['', '', '', '1', 'y', ''])
    expect(reviewers(cf)).toBe('guests')
    expect(cf.world.workers.get('tack')?.size).toBe(3)
  })

  it('asks again before it turns a running Tack over to names', async () => {
    const running = () => {
      const cf = cloudflare()
      cf.world.workers.set('tack', new Map(SAVED))
      cf.world.databases.push({ uuid: DATABASE_ID, name: 'tack' })
      return cf
    }
    const SAVED: [string, string][] = [
      ['GOOGLE_CLIENT_ID', CLIENT_ID],
      ['GOOGLE_CLIENT_SECRET', CLIENT_SECRET],
      ['OWNER_EMAIL', 'ana@example.com'],
    ]
    const kept = running()
    await kept.run([...WHO, '', 'y', '', 'y', ''])
    expect(kept.output()).toContain('That Tack may be using Google sign-in now.')
    expect(reviewers(kept)).toBe('google')

    const switched = running()
    await switched.run([...WHO, '1', 'y', '1', 'y'])
    expect(reviewers(switched)).toBe('guests')
  })

  it('shows no Google steps in a dry run', async () => {
    const cf = cloudflare()
    await cf.run([...WHO, '1'], true)
    expect(cf.calls).toEqual([])
    expect(cf.output()).not.toContain('Google sign-in you would')
    expect(cf.output()).not.toMatch(ADMIN_LINK)
    expect(cf.output()).toContain('Nothing was changed')
  })

  it('loses no token when the link fails, and finishes on the next run', async () => {
    const cf = cloudflare()
    cf.world.failOn = 'INSERT INTO admin_links'
    await expect(cf.run(GUESTS)).rejects.toThrow(/safe to run "bun run setup" again/)
    expect(cf.world.tokens).toEqual([])
    cf.world.failOn = null
    await cf.run([...KEEP, 'y'])
    expect(cf.output()).toMatch(ADMIN_LINK)
    expect(cf.output()).toMatch(TOKEN)
  })
})

describe('setup, when something is wrong', () => {
  it('changes nothing in a dry run', async () => {
    const cf = cloudflare({ loggedIn: false })
    const files = { ...cf.files }
    await cf.run(DETAILS, true)
    expect(cf.calls).toEqual([])
    expect(cf.files).toEqual(files)
    expect(cf.output()).toContain('https://tack.example.com/auth/google/callback')
    expect(cf.output()).toContain('Nothing was changed')
  })

  it('stops before any change when nobody is logged in', async () => {
    const cf = cloudflare({ loggedIn: false })
    await expect(cf.run([...DETAILS, 'n'])).rejects.toThrow('You are not logged in to Cloudflare')
    expect(changes(cf.calls)).toEqual([])
    expect(cf.files[DEPLOY_FILE]).toBeUndefined()
  })

  it('offers to log in and carries on', async () => {
    const cf = cloudflare({ loggedIn: false })
    await cf.run([...DETAILS, 'y', 'y', 'n'])
    expect(commands(cf.calls)).toContain('bunx wrangler login')
    expect(cf.world.tokens).toHaveLength(1)
  })

  it.each(['d1 create', 'migrations apply', 'bun run deploy', 'secret put', 'INSERT INTO tokens'])(
    'explains a failure at "%s" and finishes on the next run',
    async (step) => {
      const cf = cloudflare()
      cf.world.failOn = step
      await expect(cf.run(FRESH)).rejects.toThrow(/safe to run "bun run setup" again/)
      cf.world.failOn = null
      const known = cf.files[DEPLOY_FILE] !== undefined
      const isSignedUp = cf.world.workers.get('tack')?.size === 3
      await cf.run([...(known ? KEEP : DETAILS), 'y', ...(isSignedUp ? [''] : GOOGLE)])
      expect(cf.world.databases).toHaveLength(1)
      expect(cf.world.workers.get('tack')?.size).toBe(3)
      expect(cf.world.tokens).toHaveLength(1)
    },
  )

  it('shows what Wrangler said, with the secret taken out', async () => {
    const cf = cloudflare()
    cf.world.failOn = 'secret put GOOGLE_CLIENT_SECRET'
    cf.world.failWith = `rejected "${CLIENT_SECRET}"`
    const error = await cf.run(FRESH).catch((e: Error) => e.message)
    expect(error).toContain('rejected "[hidden]"')
    expect(error).not.toContain(CLIENT_SECRET)
  })
})

describe('setup answers', () => {
  it('reads an address', () => {
    expect(validateDomain(' https://Tack.Example.com/ ')).toBe('tack.example.com')
    expect(validateDomain('')).toBeNull()
    expect(validateDomain('workers.dev')).toBeNull()
    for (const bad of [
      'tack',
      'a.com/x',
      'a.com:80',
      '*.a.com',
      '1.2.3.4',
      'a b.com',
      'http://a.com',
    ]) {
      expect(() => validateDomain(bad), bad).toThrow()
    }
    expect(() => validateDomain('tack.ana.workers.dev')).toThrow('Cloudflare picks')
  })

  it('reads a name and an email', () => {
    expect(validateName(" Ana O'Brien ")).toBe("Ana O'Brien")
    for (const bad of ['', '  ', 'x'.repeat(61), 'a\nb']) expect(() => validateName(bad)).toThrow()
    expect(validateEmail(' ana@example.com ')).toBe('ana@example.com')
    for (const bad of ['', 'ana', 'ana@x', 'a b@x.com', '"<a>"@x.com']) {
      expect(() => validateEmail(bad), bad).toThrow()
    }
  })

  it('reads the last deploy from the Wrangler log', () => {
    const line = (targets: string[]) => JSON.stringify({ type: 'deploy', targets })
    const log = `${line(['https://old.ana.workers.dev'])}\n${line(['https://tack.ana.workers.dev'])}\n`
    expect(workersDevAddress(log)).toBe('https://tack.ana.workers.dev')
    expect(workersDevAddress('')).toBeNull()
    expect(workersDevAddress('not json')).toBeNull()
  })
})

describe('the deploy file', () => {
  const settings = {
    name: 'tack',
    databaseName: 'tack',
    databaseId: DATABASE_ID,
    domain: 'tack.example.com',
    hostName: 'Say "hi" \\ {}',
    contactEmail: 'ana@example.com',
    reviewers: 'guests' as const,
  }

  it('survives quotes and keeps hand edits and new limits', () => {
    const first = buildDeployConfig(base, null, settings)
    expect(parse(JSON.stringify(first)).vars?.HOST_NAME).toBe(settings.hostName)
    const edited = {
      ...first,
      compatibility_date: '2020-01-01',
      logpush: true,
      ratelimits: [{ name: 'IP_LIMITER', simple: { limit: 5, period: 60 } }],
      vars: { ...first.vars, OTHER: 'x' },
    }
    const again = buildDeployConfig(base, edited, settings)
    expect(again).toMatchObject({
      compatibility_date: base.compatibility_date,
      logpush: true,
      vars: { OTHER: 'x' },
    })
    expect(again.ratelimits?.map((limit) => limit.name)).toEqual([
      'IP_LIMITER',
      'WRITE_LIMITER',
      'SPACE_LIMITER',
    ])
    expect(again.ratelimits?.[0]).toMatchObject({ simple: { limit: 5 } })
    expect(sameConfig(first, buildDeployConfig(base, first, settings))).toBe(true)
  })

  it('gives a Tack from before Slack the schedule, and keeps one that was changed', () => {
    const { triggers, ...older } = buildDeployConfig(base, null, settings)
    expect(triggers).toEqual({ crons: ['* * * * *'] })
    expect(buildDeployConfig(base, older, settings).triggers).toEqual(triggers)
    const slower = { ...older, triggers: { crons: ['*/5 * * * *'] } }
    expect(buildDeployConfig(base, slower, settings).triggers).toEqual(slower.triggers)
  })

  it('moves between a domain and workers.dev', () => {
    const first = buildDeployConfig(base, null, settings)
    const moved = buildDeployConfig(base, first, { ...settings, domain: null })
    expect(moved.workers_dev).toBe(true)
    expect(currentDomain(moved)).toBeNull()
    expect(currentDomain(buildDeployConfig(base, moved, settings))).toBe('tack.example.com')
  })
})

describe('the neutral config', () => {
  it('names no address, account or real database', () => {
    expect(base.routes).toBeUndefined()
    expect(base.account_id).toBeUndefined()
    expect(base.vars).toBeUndefined()
    expect(base.workers_dev).toBe(false)
    expect(base.d1_databases?.[0].database_id).toMatch(/^0{8}-/)
  })
})
