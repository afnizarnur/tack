import { describe, expect, it } from 'vitest'
import { DEPLOY_FILE } from '../scripts/setup-config'
import { versionArgs } from '../scripts/version'
import { changes, cloudflare, commands, parse } from './setup-fake'

const GUESTS = ['tack.example.com', 'Ana', 'ana@example.com', '1', 'y']

async function running() {
  const cf = cloudflare()
  await cf.run(GUESTS)
  return cf
}

/** As setup left it before Slack and rate limits for spaces came, with an edit by hand. */
function age(cf: Awaited<ReturnType<typeof running>>) {
  const { triggers, ratelimits, ...rest } = parse(cf.files[DEPLOY_FILE])
  const old = { ...rest, ratelimits: ratelimits?.slice(0, 2), placement: { mode: 'smart' } }
  cf.files[DEPLOY_FILE] = JSON.stringify(old)
  return { old, triggers, ratelimits }
}

const untouched = (cf: Awaited<ReturnType<typeof running>>, file: string) => {
  expect(changes(cf.calls).filter((c) => !c.startsWith('git '))).toEqual([])
  expect(commands(cf.calls).join()).not.toContain('git pull')
  expect(cf.files[DEPLOY_FILE]).toBe(file)
}

describe('update', () => {
  it('downloads, installs, updates the tables and deploys, in that order, without questions', async () => {
    const cf = await running()
    await cf.update()
    expect(changes(cf.calls)).toEqual([
      'git rev-parse --abbrev-ref HEAD',
      'git status --porcelain --untracked-files=no',
      'git pull --ff-only origin main',
      'git fetch --tags origin',
      'bun install --frozen-lockfile',
      'bun scripts/update.ts --finish',
      `bunx wrangler d1 migrations apply DB --remote -c ${DEPLOY_FILE}`,
      'bun run deploy',
    ])
    expect(cf.output()).toContain('live at https://tack.example.com')
    expect(cf.output()).toContain('https://github.com/afnizarnur/tack/releases')
  })

  it('adds new settings and keeps the rest', async () => {
    const cf = await running()
    const { old, triggers, ratelimits } = age(cf)
    await cf.update()
    expect(parse(cf.files[DEPLOY_FILE])).toEqual({ ...old, triggers, ratelimits })
  })

  it('leaves tokens, links and how reviewers comment alone', async () => {
    const cf = await running()
    const { REVIEWERS: _, ...vars } = parse(cf.files[DEPLOY_FILE]).vars ?? {}
    cf.files[DEPLOY_FILE] = JSON.stringify({ ...parse(cf.files[DEPLOY_FILE]), vars })
    const before = [cf.world.tokens.length, cf.world.links.length]
    await cf.update()
    expect([cf.world.tokens.length, cf.world.links.length]).toEqual(before)
    expect(parse(cf.files[DEPLOY_FILE]).vars).toEqual(vars)
    expect(commands(cf.calls).join()).not.toContain('secret')
  })

  it('finds a workers.dev address, and does not ask when it cannot', async () => {
    const cf = cloudflare()
    await cf.run(['', 'Ana', 'ana@example.com', '1', 'y'])
    await cf.update()
    expect(cf.output()).toContain('live at https://tack.ana.workers.dev')
    expect(parse(cf.files[DEPLOY_FILE])).toMatchObject({ workers_dev: true })
  })

  it('uses the account in the settings when the login has more', async () => {
    const cf = await running()
    cf.world.accounts = [{ id: 'acc-0', name: 'Work' }, ...cf.world.accounts]
    await cf.update()
    const envs = cf.calls.filter((c) => /d1|deploy/.test(c.command)).map((c) => c.options.env)
    for (const env of envs) expect(env).toMatchObject({ CLOUDFLARE_ACCOUNT_ID: 'acc-1' })
  })

  it('offers to log in and carries on', async () => {
    const cf = await running()
    cf.world.loggedIn = false
    await cf.update(['y'])
    expect(commands(cf.calls)).toContain('bun run deploy')
  })
})

describe('the version a deploy writes down', () => {
  it('is the newest release tag', () => {
    expect(versionArgs('v0.6.0\n')).toEqual(['--var', 'TACK_VERSION:v0.6.0'])
  })

  it('is left out without one', () => {
    for (const odd of ['', 'fatal: no names found', 'nightly', 'v1.2']) {
      expect(versionArgs(odd)).toEqual([])
    }
  })

  it('does not stop an update when the tags cannot be read', async () => {
    const cf = await running()
    cf.world.failOn = 'git fetch'
    await cf.update()
    expect(cf.output()).toContain('live at')
  })
})

describe('update, when it has to stop', () => {
  it('needs a Tack that was set up', async () => {
    const cf = cloudflare()
    await expect(cf.update()).rejects.toThrow('bun run setup')
    expect(cf.calls).toEqual([])
  })

  it('changes nothing on another branch', async () => {
    const cf = await running()
    const file = cf.files[DEPLOY_FILE]
    cf.world.branch = 'my-idea'
    await expect(cf.update()).rejects.toThrow('my-idea')
    untouched(cf, file)
  })

  it('changes nothing when Tack was edited, and names the files', async () => {
    const cf = await running()
    const file = cf.files[DEPLOY_FILE]
    cf.world.changed = ' M README.md\n'
    await expect(cf.update()).rejects.toThrow('README.md')
    untouched(cf, file)
  })

  it('changes nothing in a folder without Git', async () => {
    const cf = await running()
    const file = cf.files[DEPLOY_FILE]
    cf.world.failOn = 'git rev-parse'
    await expect(cf.update()).rejects.toThrow('Git')
    untouched(cf, file)
  })

  it('stops before any change in another Cloudflare account', async () => {
    const cf = await running()
    cf.world.accounts = [{ id: 'acc-2', name: 'Other' }]
    await expect(cf.update()).rejects.toThrow('account')
    expect(commands(cf.calls).join()).not.toMatch(/migrations|run deploy/)
  })

  it.each([
    ['git pull', 'bun install'],
    ['bun install', 'bun scripts/update.ts'],
    ['d1 list', 'd1 migrations'],
    ['d1 migrations', 'bun run deploy'],
  ])('does nothing more when "%s" fails, and finishes when run again', async (broken, next) => {
    const cf = await running()
    cf.world.failOn = broken
    await expect(cf.update()).rejects.toThrow('"bun run update" again')
    expect(commands(cf.calls).join()).not.toContain(next)
    cf.world.failOn = null
    await cf.update()
    expect(cf.output()).toContain('live at')
  })

  it('says to run update again when the deploy fails', async () => {
    const cf = await running()
    cf.world.failOn = 'bun run deploy'
    await expect(cf.update()).rejects.toThrow('"bun run update" again')
  })

  it('does not say it is live when the second half fails', async () => {
    const cf = await running()
    cf.world.failOn = 'bun scripts/update.ts'
    await cf.update()
    expect(cf.output()).not.toContain('live at')
  })
})
