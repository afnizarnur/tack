import { env } from 'cloudflare:workers'
import type { NewThreadInput, ThreadDetail } from '@tack/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { authors, comments, events, projects, reactions, threads } from '../src/db/schema'
import { createProject, PROJECT_LIMIT, type ProjectRow } from '../src/services/projects'
import { createThread } from '../src/services/threads'
import { createToken } from '../src/services/tokens'
import { answerOf, call, headersFor, rpc, runTool, validInput } from './helpers'

const ORIGIN = 'https://proto.pages.dev'
const HOST_TOOLS = [
  'create_admin_link',
  'create_invite',
  'create_token_link',
  'list_invites',
  'pause_space',
  'revoke_invite',
]

type Target = { projectId: string; threadId: string; commentId: string }
type ToolCase = { tool: string; args: (t: Target) => Record<string, unknown>; before?: string }

const cases: ToolCase[] = [
  { tool: 'update_project', args: ({ projectId }) => ({ projectId, name: 'Taken' }) },
  { tool: 'update_project', args: ({ projectId }) => ({ projectId }) },
  { tool: 'update_project', args: ({ projectId }) => ({ projectId, rotateReviewCode: true }) },
  { tool: 'connect_slack', args: ({ projectId }) => ({ projectId, webhookUrl: null }) },
  { tool: 'list_threads', args: ({ projectId }) => ({ projectId, status: 'all' }) },
  { tool: 'get_thread', args: ({ projectId, threadId }) => ({ projectId, threadId }) },
  { tool: 'reply', args: ({ projectId, threadId }) => ({ projectId, threadId, body: 'Hi' }) },
  { tool: 'react', args: ({ projectId, commentId }) => ({ projectId, commentId, emoji: '👍' }) },
  { tool: 'resolve', args: ({ projectId, threadId }) => ({ projectId, threadId, note: 'Done' }) },
  {
    tool: 'reopen',
    args: ({ projectId, threadId }) => ({ projectId, threadId }),
    before: 'resolve',
  },
  { tool: 'delete_comment', args: ({ projectId, commentId }) => ({ projectId, commentId }) },
  { tool: 'delete_thread', args: ({ projectId, threadId }) => ({ projectId, threadId }) },
]

let host: string
let guest: string
let hostProject: ProjectRow
let guestProject: ProjectRow
let target: Target

const visitor = { kind: 'user', name: 'Nico', picture: null, isOwner: false, guest: false } as const

const startThread = (project: ProjectRow): Promise<ThreadDetail> =>
  createThread(env, project, { ...visitor, userId: 'u1' }, validInput() as NewThreadInput)

async function everything() {
  const d = db(env)
  return Promise.all(
    [projects, threads, comments, events, reactions, authors].map((table) =>
      d.select().from(table),
    ),
  )
}

const admin = (token: string, method = 'GET', body?: unknown) =>
  call('/admin/projects', {
    method,
    headers: { Authorization: `Bearer ${token}`, 'CF-Connecting-IP': crypto.randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

beforeEach(async () => {
  host = (await createToken(env, 'default', 'Host')).token
  guest = (await createToken(env, 'space-b', 'Guest')).token
  hostProject = await createProject(env, 'default', { name: 'Hosted', allowedOrigins: [ORIGIN] })
  guestProject = await createProject(env, 'space-b', { name: 'Invited' })
  const thread = await startThread(hostProject)
  target = {
    projectId: hostProject.id,
    threadId: thread.id,
    commentId: thread.comments[0].id,
  }
})

it('covers every tool that takes a project', async () => {
  const { result } = await rpc(host, 'tools/list')
  const taking = (result.tools as { name: string; inputSchema: { properties?: object } }[])
    .filter((tool) => 'projectId' in (tool.inputSchema.properties ?? {}))
    .map((tool) => tool.name)
  expect(new Set(cases.map((c) => c.tool))).toEqual(new Set(taking))
})

describe.each(cases)('$tool', ({ tool, args, before }) => {
  it('works in its own space', async () => {
    if (before) await runTool(host, before, args(target))
    expect((await runTool(host, tool, args(target))).isError).toBeFalsy()
  })

  it('answers for another space as it does for a project that does not exist', async () => {
    const untouched = await everything()
    const foreign = await runTool(guest, tool, args(target))
    const missing = await runTool(guest, tool, args({ ...target, projectId: crypto.randomUUID() }))
    expect(foreign).toEqual(missing)
    expect(foreign.isError).toBe(true)
    expect(answerOf(foreign)).toEqual({ error: 'not_found' })
    expect(await everything()).toEqual(untouched)
  })
})

it('does not reach a foreign thread or comment through its own project', async () => {
  const untouched = await everything()
  const mixed = { ...target, projectId: guestProject.id }
  for (const { tool, args } of cases.filter(
    (c) => !['update_project', 'connect_slack', 'list_threads'].includes(c.tool),
  )) {
    expect(answerOf(await runTool(guest, tool, args(mixed)))).toEqual({ error: 'not_found' })
  }
  expect((await everything()).slice(0, 5)).toEqual(untouched.slice(0, 5))
})

describe('lists', () => {
  const ids = (list: { projects: { id: string }[] }) => list.projects.map((p) => p.id)

  it('hold only the projects of the space', async () => {
    expect(ids(answerOf(await runTool(guest, 'list_projects')))).toEqual([guestProject.id])
    expect(ids(answerOf(await runTool(host, 'list_projects')))).toEqual([hostProject.id])
    expect(ids(await (await admin(guest)).json())).toEqual([guestProject.id])
    expect(ids(await (await admin(host)).json())).toEqual([hostProject.id])
  })

  it('are empty in an empty space', async () => {
    const { token } = await createToken(env, 'space-c', 'New')
    expect(answerOf(await runTool(token, 'list_projects'))).toEqual({ projects: [] })
    expect(await (await admin(token)).json()).toEqual({ projects: [] })
    expect(answerOf(await runTool(token, 'list_threads', { url: ORIGIN }))).toEqual({
      error: 'no_project_matches',
      candidates: [],
    })
  })
})

describe('list_threads by url', () => {
  const byUrl = async (token: string, url: string) =>
    answerOf(await runTool(token, 'list_threads', { url }))

  it('never names a project from another space', async () => {
    const known = await runTool(guest, 'list_threads', { url: `${ORIGIN}/home` })
    const unknown = await runTool(guest, 'list_threads', { url: 'https://nobody.example.com/home' })
    expect(known).toEqual(unknown)
    expect(answerOf(known)).toEqual({
      error: 'no_project_matches',
      candidates: [{ id: guestProject.id, name: 'Invited' }],
    })
  })

  it('finds its own project when both spaces list the address', async () => {
    const own = await createProject(env, 'space-b', { name: 'Same', allowedOrigins: [ORIGIN] })
    expect((await byUrl(guest, `${ORIGIN}/home`)).project).toEqual({ id: own.id, name: 'Same' })
    const hosted = await byUrl(host, `${ORIGIN}/home`)
    expect(hosted.project.id).toBe(hostProject.id)
    expect(hosted.threads).toHaveLength(1)
  })

  it('names only its own candidates when several match', async () => {
    const second = await createProject(env, 'space-b', { name: 'Second' })
    const answer = await byUrl(guest, 'http://localhost:3000/')
    expect(answer.error).toBe('multiple_projects_match')
    expect(answer.candidates.map((p: { id: string }) => p.id).sort()).toEqual(
      [guestProject.id, second.id].sort(),
    )
  })
})

describe('new projects', () => {
  it('belong to the space of the token', async () => {
    const viaTool = answerOf(await runTool(guest, 'create_project', { name: 'One' }))
    const viaAdmin = await (await admin(guest, 'POST', { name: 'Two' })).json<ProjectRow>()
    expect([viaTool.workspaceId, viaAdmin.workspaceId]).toEqual(['space-b', 'space-b'])
    const hosted = answerOf(await runTool(host, 'create_project', { name: 'Three' }))
    expect(hosted.workspaceId).toBe('default')
  })

  it('stop at the limit in an invited space, even when made at once', async () => {
    const make = () => runTool(guest, 'create_project', { name: 'More' })
    const answers = await Promise.all(Array.from({ length: PROJECT_LIMIT + 2 }, make))
    expect(PROJECT_LIMIT).toBe(20)
    expect(answers.filter((a) => !a.isError)).toHaveLength(PROJECT_LIMIT - 1)
    expect(answerOf(await make())).toEqual({ error: 'project_limit' })
    const refused = await admin(guest, 'POST', { name: 'More' })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'project_limit' })
  })

  it('have no limit in the space of the host', async () => {
    for (let i = 0; i < PROJECT_LIMIT + 1; i++) {
      await createProject(env, 'default', { name: `P${i}` })
    }
    expect(answerOf(await runTool(host, 'list_projects')).projects).toHaveLength(PROJECT_LIMIT + 2)
  })
})

it('finds a project of any space by its public key', async () => {
  for (const project of [hostProject, guestProject]) {
    const res = await call('/v1/boot', { headers: headersFor(project) })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ project: { id: project.id } })
  }
})

describe('the tools of the host', () => {
  const names = async (token: string) =>
    (await rpc(token, 'tools/list')).result.tools.map((t: { name: string }) => t.name) as string[]

  it('are listed for the host only', async () => {
    const hosted = await names(host)
    expect(hosted).toEqual(expect.arrayContaining(HOST_TOOLS))
    expect((await names(guest)).sort()).toEqual(
      hosted.filter((name) => !HOST_TOOLS.includes(name)).sort(),
    )
  })

  it.each(HOST_TOOLS)('answer a guest who calls %s as an unknown tool', async (tool) => {
    const args = { name: 'Ana', email: 'ana@example.com', inviteId: 'x' }
    const answer = await runTool(guest, tool, args)
    const unknown = await runTool(guest, 'no_such_tool', args)
    expect(answer.isError).toBe(true)
    expect(JSON.stringify(answer)).toBe(JSON.stringify(unknown).replaceAll('no_such_tool', tool))
  })
})
