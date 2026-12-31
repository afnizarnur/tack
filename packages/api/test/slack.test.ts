import { env } from 'cloudflare:workers'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/client'
import { comments, projects, threads, workspaces } from '../src/db/schema'
import { createProject, getProjectById, type ProjectRow } from '../src/services/projects'
import { GROUP_MS, sendWaiting } from '../src/services/slack'
import { slackMessage } from '../src/services/slack-message'
import { createToken } from '../src/services/tokens'
import { answerOf, call, runTool, signIn, validInput } from './helpers'

const HOOK = 'https://hooks.slack.com/services/T000/B000/secretsecret'
const ORIGIN = 'https://proto.pages.dev'

type Message = { text: string; blocks?: { elements: { elements: Part[] }[] }[] }
type Part = { type: string; text: string; url?: string }

let sent: { url: string; message: Message }[]
let answer: () => Response | Promise<Response>
let token: string
let project: ProjectRow

beforeEach(async () => {
  sent = []
  answer = () => new Response('ok')
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    sent.push({ url: String(input), message: JSON.parse(String(init?.body)) })
    return answer()
  })
  token = (await createToken(env, 'default', 'Host')).token
  project = await createProject(env, 'default', { name: 'Checkout', allowedOrigins: [ORIGIN] })
})

afterEach(() => vi.restoreAllMocks())

const connect = (webhookUrl: string | null = HOOK, who = token) =>
  runTool(who, 'connect_slack', { projectId: project.id, webhookUrl })

/** Connected, with the test message out of the way. */
async function connected() {
  expect(answerOf(await connect())).toEqual({ slack: 'connected' })
  // Comments made in the same millisecond would count as old.
  await db(env)
    .update(projects)
    .set({ slackSentAt: Date.now() - 1000 })
  sent = []
}

const row = async () => (await getProjectById(env, 'default', project.id)) as ProjectRow
const later = (ms = GROUP_MS + 1000) => sendWaiting(env, Date.now() + ms)
const partsOf = (message: Message) =>
  message.blocks?.flatMap((b) => b.elements.flatMap((e) => e.elements)) ?? []
const textOf = (message: Message) =>
  partsOf(message)
    .map((p) => p.text)
    .join('')

async function comment(body: string, name = 'Maya', input: Record<string, unknown> = {}) {
  const { headers } = await signIn(project, { name })
  const res = await call('/v1/threads', {
    method: 'POST',
    headers,
    body: JSON.stringify(validInput({ body, ...input })),
  })
  expect(res.status).toBe(201)
  const thread = await res.json<{ id: string; comments: { id: string }[] }>()
  return { headers, id: thread.id, commentId: thread.comments[0].id }
}

const reply = (thread: { headers: Record<string, string>; id: string }, body: string) =>
  call(`/v1/threads/${thread.id}/comments`, {
    method: 'POST',
    headers: thread.headers,
    body: JSON.stringify({ body }),
  })

describe('connecting', () => {
  it('sends a test message, and never shows the address again', async () => {
    const made = await connect()
    expect(answerOf(made)).toEqual({ slack: 'connected' })
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe(HOOK)
    expect(sent[0].message.text).toContain('Checkout')

    const answers = [
      made,
      await runTool(token, 'list_projects'),
      await runTool(token, 'update_project', { projectId: project.id, name: 'Till' }),
      await (
        await call('/admin/projects', { headers: { Authorization: `Bearer ${token}` } })
      ).json(),
    ]
    const all = JSON.stringify(answers)
    expect(all).not.toContain('hooks.slack.com')
    expect(all).not.toContain('slackUrl')
    expect(answerOf(answers[1] as never).projects[0].slack).toBe('connected')
  })

  it.each([
    'http://hooks.slack.com/services/T0/B0/abc',
    'https://hooks.slack.com.evil.com/services/T0/B0/abc',
    'https://evil.com/?https://hooks.slack.com/services/T0/B0/abc',
    'https://hooks.slack.com/services/../../evil',
    'https://hooks.slack.com@evil.com/services/T0/B0/abc',
    'http://localhost:8787/services/T0/B0/abc',
  ])('takes only a Slack address, not %s', async (url) => {
    expect(answerOf(await connect(url))).toEqual({ error: 'invalid_input' })
    expect(sent).toEqual([])
    expect((await row()).slackUrl).toBeNull()
  })

  it('saves nothing when Slack refuses it or does not answer', async () => {
    answer = () => new Response('no_service', { status: 404 })
    expect(answerOf(await connect())).toEqual({ error: 'slack_refused', reason: 'no_service' })
    answer = () => Promise.reject(new Error('offline'))
    expect(answerOf(await connect())).toEqual({ error: 'slack_refused', reason: 'no_answer' })
    expect((await row()).slackUrl).toBeNull()
  })

  it('does not work on a project of another space', async () => {
    const other = await createToken(env, 'other-space', 'Ana')
    expect(answerOf(await connect(HOOK, other.token))).toEqual({ error: 'not_found' })
    expect(sent).toEqual([])
  })

  it('stops with null', async () => {
    await connected()
    await comment('Too late')
    expect(answerOf(await connect(null))).toEqual({ slack: null })
    await later()
    expect(sent).toEqual([])
    expect(await row()).toMatchObject({ slackUrl: null, slackWaitingSince: null })
  })
})

describe('sending', () => {
  it('does nothing for a project without Slack', async () => {
    await comment('Hello')
    await later()
    expect(sent).toEqual([])
    expect((await row()).slackWaitingSince).toBeNull()
  })

  it('waits two minutes, then puts everything in one message with links, once', async () => {
    await connected()
    const first = await comment('Could the title be warmer?')
    await comment('Swap these two', 'Rodrigo')
    await reply(first, 'Yes, that reads better')
    await sendWaiting(env, Date.now())
    expect(sent).toEqual([])
    await later()
    expect(sent).toHaveLength(1)
    const { message } = sent[0]
    expect(message.text).toBe('Checkout: 3 new comments')
    const text = textOf(message)
    expect(text).toContain('Maya on /home\nCould the title be warmer?')
    expect(text).toContain('Rodrigo on /home\nSwap these two')
    expect(text).toContain('Maya replied on /home\nYes, that reads better')
    const links = partsOf(message).filter((p) => p.type === 'link')
    expect(links.map((l) => l.url)).toContain(
      `${ORIGIN}/home?review=${project.reviewCode}&tack=${first.id}`,
    )
    await later(2 * GROUP_MS)
    expect(sent).toHaveLength(1)
  })

  it('leaves out the assistant, deleted comments and what came before connecting', async () => {
    const old = await comment('From before')
    await db(env)
      .update(comments)
      .set({ createdAt: Date.now() - 60_000 })
    await connected()
    await runTool(token, 'reply', { projectId: project.id, threadId: old.id, body: 'On it' })
    expect((await row()).slackWaitingSince).toBeNull()
    const gone = await comment('Never mind')
    await call(`/v1/comments/${gone.commentId}`, { method: 'DELETE', headers: gone.headers })
    await later()
    expect(sent).toEqual([])
    // That run was in the future, so go back.
    await db(env)
      .update(projects)
      .set({ slackSentAt: Date.now() - 1000 })
    await comment('This one')
    await runTool(token, 'reply', { projectId: project.id, threadId: old.id, body: 'Done' })
    await later()
    expect(sent).toHaveLength(1)
    expect(sent[0].message.text).toBe('Checkout: 1 new comment')
    expect(textOf(sent[0].message)).not.toMatch(/On it|Done|Never mind|From before/)
  })

  it.each([429, 500, 302])('tries again later after a %i', async (status) => {
    await connected()
    await comment('Keep me')
    answer = () => new Response('', { status })
    await later()
    expect(sent).toHaveLength(1)
    answer = () => new Response('ok')
    await later(2 * GROUP_MS + 2000)
    expect(sent).toHaveLength(2)
    expect(textOf(sent[1].message)).toContain('Keep me')
    expect((await row()).slackError).toBeNull()
  })

  it('stops when Slack says the address is gone, says so, and starts again when connected', async () => {
    await connected()
    await comment('Anyone?')
    answer = () => new Response('no_service', { status: 404 })
    await later()
    await comment('Still there?')
    await later(3 * GROUP_MS)
    expect(sent).toHaveLength(1)
    const listed = answerOf(await runTool(token, 'list_projects'))
    expect(listed.projects[0].slack).toBe('failing')
    answer = () => new Response('ok')
    await connected()
    await comment('Back')
    await later()
    expect(sent).toHaveLength(1)
  })

  it('sends a comment that arrives while a message is on its way in the next one', async () => {
    await connected()
    await comment('First')
    const at = Date.now() + GROUP_MS + 1000
    answer = async () => {
      answer = () => new Response('ok')
      const { id } = await comment('Second')
      await db(env).update(comments).set({ createdAt: at }).where(eq(comments.threadId, id))
      await db(env).update(threads).set({ lastActivityAt: at }).where(eq(threads.id, id))
      return new Response('ok')
    }
    await sendWaiting(env, at)
    expect(sent).toHaveLength(1)
    expect(textOf(sent[0].message)).not.toContain('Second')
    expect((await row()).slackWaitingSince).toBe(at)
    await sendWaiting(env, at + GROUP_MS)
    expect(sent).toHaveLength(2)
    expect(textOf(sent[1].message)).toContain('Second')
    expect(textOf(sent[1].message)).not.toContain('First')
  })

  it('sends once when two runs overlap', async () => {
    await connected()
    await comment('Only once')
    const at = Date.now() + GROUP_MS + 1000
    await Promise.all([sendWaiting(env, at), sendWaiting(env, at)])
    expect(sent).toHaveLength(1)
  })

  it('stays quiet while a space is paused', async () => {
    await connected()
    await comment('Hush')
    await db(env)
      .insert(workspaces)
      .values({ id: 'default', name: 'Host', createdAt: 0, pausedAt: 1 })
      .onConflictDoUpdate({ target: workspaces.id, set: { pausedAt: 1 } })
    await later()
    expect(sent).toEqual([])
  })
})

describe('the message', () => {
  const where = { name: 'A & <B>', reviewCode: 'code', allowedOrigins: [ORIGIN] }
  const one = (over = {}) => ({
    threadId: 't1',
    pageUrl: `${ORIGIN}/a?state=empty#/tab`,
    author: 'Maya',
    body: 'Hi',
    isReply: false,
    ...over,
  })

  it('never lets a comment, a name or a project notify a channel', () => {
    const message = slackMessage(where, [
      one({ body: '<!channel> *hi* <https://evil.com|Open>', author: '<!here>' }),
    ]) as Message
    expect(message.text).toBe('A &amp; &lt;B&gt;: 1 new comment')
    expect(new Set(partsOf(message).map((p) => p.type))).toEqual(new Set(['text', 'link']))
    expect(partsOf(message).find((p) => p.text.includes('<!channel>'))?.type).toBe('text')
  })

  it('keeps the state and the route in a link, and makes none for other addresses', () => {
    const linkOf = (pageUrl: string) =>
      partsOf(slackMessage(where, [one({ pageUrl })]) as Message).find((p) => p.type === 'link')
        ?.url
    expect(linkOf(`${ORIGIN}/a?state=empty#/tab`)).toBe(
      `${ORIGIN}/a?state=empty&review=code&tack=t1#/tab`,
    )
    expect(linkOf('http://localhost:3000/a')).toBeUndefined()
    expect(linkOf('https://elsewhere.com/a')).toBeUndefined()
  })

  it('shows ten comments, each cut at 300 characters', () => {
    const many = Array.from({ length: 24 }, (_, i) => one({ body: `${i} ${'é'.repeat(400)}` }))
    const message = slackMessage(where, many) as Message
    expect(message.text).toContain('24 new comments')
    expect(partsOf(message).filter((p) => p.type === 'link')).toHaveLength(10)
    expect(textOf(message)).toContain('and 14 more')
    expect(partsOf(message).every((p) => [...p.text].length <= 301)).toBe(true)
  })
})
