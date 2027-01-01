import { env } from 'cloudflare:workers'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { NewThreadInput, ThreadDetail } from '@tack/shared'
import { describe, expect, it } from 'vitest'
import { createServer } from '../src/mcp'
import { createProject, type ProjectRow } from '../src/services/projects'
import { createThread } from '../src/services/threads'
import { createToken } from '../src/services/tokens'
import { call, seedProject, validInput } from './helpers'

const OWNER = 'Afnizar'

async function connect(baseUrl = 'https://tack.example.workers.dev') {
  const server = createServer({
    env,
    token: { tokenId: crypto.randomUUID(), ownerName: OWNER, workspaceId: 'default' },
    baseUrl,
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0' })
  await Promise.all([server.connect(a), client.connect(b)])
  const run = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args })
  const raw = (r: Awaited<ReturnType<typeof run>>) => (r.content as { text: string }[])[0].text
  const json = (r: Awaited<ReturnType<typeof run>>) => JSON.parse(raw(r))
  return { client, run, json, raw }
}

async function seedThread(
  project: Pick<ProjectRow, 'id'>,
  overrides: Record<string, unknown> = {},
  name = 'Rodrigo',
) {
  return createThread(
    env,
    project as ProjectRow,
    {
      kind: 'user',
      userId: crypto.randomUUID(),
      name,
      picture: null,
      isOwner: false,
      guest: false,
    },
    validInput(overrides) as NewThreadInput,
  )
}

describe('mcp server', () => {
  it('lists the tools', async () => {
    const { client } = await connect()
    const tools = await client.listTools()
    expect(tools.tools.map((t) => t.name).sort()).toEqual([
      'connect_slack',
      'create_admin_link',
      'create_invite',
      'create_project',
      'create_token_link',
      'delete_comment',
      'delete_thread',
      'get_thread',
      'list_invites',
      'list_projects',
      'list_threads',
      'pause_space',
      'react',
      'reopen',
      'reply',
      'resolve',
      'revoke_invite',
      'update_project',
    ])
    for (const t of tools.tools) expect(t.description?.length).toBeGreaterThan(20)
    expect(tools.tools.find((t) => t.name === 'delete_comment')?.description).toContain(
      "Deleting a thread's last comment deletes the thread.",
    )
    const readOnly = tools.tools
      .filter((t) => t.annotations?.readOnlyHint)
      .map((t) => t.name)
      .sort()
    expect(readOnly).toEqual(['get_thread', 'list_invites', 'list_projects', 'list_threads'])
  })

  it('deletes a reviewer thread and bounds list limits', async () => {
    const { run, json } = await connect()
    const made = json(
      await run('create_project', { name: 'Demo', allowedOrigins: ['https://demo.pages.dev'] }),
    )
    const keep = await seedThread(made)
    const gone = await seedThread(made)
    expect(json(await run('delete_thread', { projectId: made.id, threadId: gone.id }))).toEqual({
      deleted: true,
    })
    const after = await run('get_thread', { projectId: made.id, threadId: gone.id })
    expect(after.isError).toBe(true)
    expect(json(after)).toEqual({ error: 'not_found' })
    const ids = json(await run('list_threads', { projectId: made.id })).threads.map(
      (t: { id: string }) => t.id,
    )
    expect(ids).toEqual([keep.id])

    const one = await run('list_threads', { projectId: made.id, limit: 1 })
    expect(json(one).threads).toHaveLength(1)
    expect(json(one).threads[0].element).not.toHaveProperty('markup')
    for (const limit of [0, 201, 1.5]) {
      expect((await run('list_threads', { projectId: made.id, limit })).isError).toBe(true)
    }
  })

  it('manages projects with setup snippets', async () => {
    const { run, json } = await connect()
    const made = json(
      await run('create_project', { name: 'Demo', allowedOrigins: ['https://demo.pages.dev'] }),
    )
    expect(made.key).toMatch(/^pk_/)
    expect(made.snippet).toBe(
      `<script src="https://tack.example.workers.dev/loader.js" data-tack-key="${made.key}" defer></script>`,
    )
    expect(made.reviewParam).toBe(`?review=${made.reviewCode}`)
    const listed = json(await run('list_projects'))
    expect(listed.projects.find((p: { id: string }) => p.id === made.id).reviewCode).toBe(
      made.reviewCode,
    )
    const updated = json(
      await run('update_project', { projectId: made.id, name: 'Demo 2', rotateKey: true }),
    )
    expect(updated.name).toBe('Demo 2')
    expect(updated.key).not.toBe(made.key)
    expect(updated.snippet).toContain(updated.key)
    const missing = await run('update_project', { projectId: crypto.randomUUID(), name: 'x' })
    expect(missing.isError).toBe(true)
    expect(json(missing)).toEqual({ error: 'not_found' })
  })

  it('returns a tool error for invalid project input', async () => {
    const { run, json } = await connect()
    const bad = await run('create_project', { name: 'Bad', allowedOrigins: ['https://a.com/path'] })
    expect(bad.isError).toBe(true)
    expect(json(bad)).toEqual({ error: 'invalid_input' })
  })

  it('finds threads by url, resolves with a note as Claude, and hides secrets', async () => {
    const { run, json, raw } = await connect()
    const made = json(
      await run('create_project', { name: 'Demo', allowedOrigins: ['https://demo.pages.dev'] }),
    )
    const thread = await seedThread(made, {
      pageUrl: 'https://demo.pages.dev/pricing',
      kind: 'copy',
    })
    await seedThread(made, { pageUrl: 'https://demo.pages.dev/about' })

    const listing = await run('list_threads', { url: 'https://demo.pages.dev/pricing' })
    expect(json(listing).threads.map((t: { id: string }) => t.id)).toEqual([thread.id])
    expect(raw(listing)).not.toContain(made.reviewCode)
    expect(raw(listing)).not.toContain(made.key)
    expect(raw(listing)).not.toContain('reviewCode')
    expect(
      json(await run('list_threads', { projectId: made.id, status: 'all' })).threads,
    ).toHaveLength(2)
    expect(
      json(await run('list_threads', { projectId: made.id, kind: 'copy' })).threads,
    ).toHaveLength(1)

    const got = await run('get_thread', { projectId: made.id, threadId: thread.id })
    expect(json(got).id).toBe(thread.id)

    const reply = await run('reply', { projectId: made.id, threadId: thread.id, body: 'Looking' })
    expect(json(reply).author.name).toBe('Claude, for Afnizar')
    expect(raw(reply)).not.toContain(made.key)

    const resolved = json(
      await run('resolve', {
        projectId: made.id,
        threadId: thread.id,
        note: 'Shortened the heading',
        deployVersion: 'abc123',
      }),
    ) as ThreadDetail
    expect(resolved.status).toBe('resolved')
    expect(resolved.resolvedBy?.name).toBe('Claude, for Afnizar')
    expect(resolved.resolvedVersion).toBe('abc123')
    expect(resolved.comments.at(-1)?.body).toBe('Shortened the heading')
    expect(resolved.resolvedChanges).toBeNull()

    const reopened = json(
      await run('reopen', { projectId: made.id, threadId: thread.id }),
    ) as ThreadDetail
    expect(reopened.status).toBe('open')
  })

  it('reports unmatched, ambiguous and malformed urls as tool errors', async () => {
    const { run, json } = await connect()
    const a = await createProject(env, 'default', {
      name: 'A',
      allowedOrigins: ['https://a-shared.pages.dev'],
    })
    const b = await createProject(env, 'default', {
      name: 'B',
      allowedOrigins: ['https://a-shared.pages.dev'],
    })

    const none = await run('list_threads', { url: 'https://unknown.example.com/' })
    expect(none.isError).toBe(true)
    expect(json(none).error).toBe('no_project_matches')
    expect(json(none).candidates.length).toBeGreaterThan(0)

    const multi = await run('list_threads', { url: 'https://a-shared.pages.dev/' })
    expect(multi.isError).toBe(true)
    expect(json(multi).error).toBe('multiple_projects_match')
    expect(json(multi).candidates).toEqual(
      expect.arrayContaining([
        { id: a.id, name: 'A' },
        { id: b.id, name: 'B' },
      ]),
    )

    const local = await run('list_threads', { url: 'http://localhost:3000/' })
    expect(local.isError).toBe(true)
    expect(json(local).error).toBe('multiple_projects_match')
    expect(
      json(local).candidates.every((c: object) => Object.keys(c).sort().join() === 'id,name'),
    ).toBe(true)
    expect(json(await run('list_threads', { projectId: a.id })).threads).toEqual([])

    for (const url of ['ftp://a-shared.pages.dev/', 'not a url', 'javascript:alert(1)']) {
      const bad = await run('list_threads', { url })
      expect(bad.isError).toBe(true)
      expect(json(bad)).toEqual({ error: 'invalid_input' })
    }
    for (const args of [{}, { projectId: a.id, url: 'https://a-shared.pages.dev/' }]) {
      const bad = await run('list_threads', args)
      expect(bad.isError).toBe(true)
      expect(json(bad)).toEqual({ error: 'invalid_input' })
    }
  })

  it('does not resolve keep threads and leaves no stray note', async () => {
    const { run, json } = await connect()
    const project = await seedProject()
    const keep = await seedThread(project, { kind: 'keep' })
    const res = await run('resolve', { projectId: project.id, threadId: keep.id, note: 'done' })
    expect(res.isError).toBe(true)
    expect(json(res)).toEqual({ error: 'keep_cannot_resolve' })
    const after = json(
      await run('get_thread', { projectId: project.id, threadId: keep.id }),
    ) as ThreadDetail
    expect(after.comments).toHaveLength(1)
  })

  it('scopes threads to their project', async () => {
    const { run, json } = await connect()
    const one = await seedProject()
    const two = await seedProject()
    const thread = await seedThread(one)
    const res = await run('get_thread', { projectId: two.id, threadId: thread.id })
    expect(res.isError).toBe(true)
    expect(json(res)).toEqual({ error: 'not_found' })
    const noProject = await run('get_thread', {
      projectId: crypto.randomUUID(),
      threadId: thread.id,
    })
    expect(json(noProject)).toEqual({ error: 'not_found' })
  })

  it("lets the token delete a reviewer's comment", async () => {
    const { run, json } = await connect()
    const project = await seedProject()
    const thread = await seedThread(project)
    const keep = json(
      await run('reply', { projectId: project.id, threadId: thread.id, body: 'Done' }),
    ) as { id: string }
    const commentId = thread.comments[0].id
    expect(json(await run('delete_comment', { projectId: project.id, commentId }))).toEqual({
      deleted: true,
    })
    const after = json(
      await run('get_thread', { projectId: project.id, threadId: thread.id }),
    ) as ThreadDetail
    expect(after.comments.map((c) => c.id)).toEqual([keep.id])
    const again = await run('delete_comment', { projectId: project.id, commentId })
    expect(again.isError).toBe(true)
    expect(json(again)).toEqual({ error: 'not_found' })
  })

  it('deleting the last comment through the token deletes the thread', async () => {
    const { run, json } = await connect()
    const project = await seedProject()
    const thread = await seedThread(project)
    const commentId = thread.comments[0].id
    expect(json(await run('delete_comment', { projectId: project.id, commentId }))).toEqual({
      deleted: true,
    })
    const gone = await run('get_thread', { projectId: project.id, threadId: thread.id })
    expect(json(gone)).toEqual({ error: 'not_found' })
    const list = json(await run('list_threads', { projectId: project.id, status: 'all' })) as {
      threads: { id: string }[]
    }
    expect(list.threads.map((t) => t.id)).not.toContain(thread.id)
  })
})

describe('/mcp over http', () => {
  it('completes initialize and tools/list through the Worker', async () => {
    const { token } = await createToken(env, 'default', 'Http')
    const headers = {
      Authorization: `Bearer ${token}`,
      'CF-Connecting-IP': crypto.randomUUID(),
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    }
    const rpc = async (body: unknown) => {
      const res = await call('/mcp', { method: 'POST', headers, body: JSON.stringify(body) })
      expect(res.status).toBe(200)
      const raw = await res.text()
      const data =
        raw
          .split('\n')
          .find((l) => l.startsWith('data:'))
          ?.slice(5) ?? raw
      return JSON.parse(data)
    }
    const init = await rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      },
    })
    expect(init.result.serverInfo.name).toBe('tack')
    const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    expect(list.result.tools).toHaveLength(18)
  })
})
