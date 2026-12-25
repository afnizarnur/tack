import {
  BlockInput,
  EditCommentInput,
  GuestInput,
  Kind,
  type Me,
  MoveThreadInput,
  NewCommentInput,
  NewThreadInput,
  originAllowed,
  ReactionInput,
  RefreshSpotInput,
  RemoveReactionInput,
  ResolveThreadInput,
  SaveChangesInput,
  SessionInput,
} from '@tack/shared'
import { type Context, Hono } from 'hono'
import { z } from 'zod'
import type { Env } from '../env'
import { notYours, ServiceError } from '../lib/errors'
import { reviewerMode } from '../lib/reviewers'
import { type GateVariables, gate } from '../middleware/gate'
import { type Actor, findUserAuthor } from '../services/authors'
import { blockAuthor, getPerson, listBlocked, unblock } from '../services/blocks'
import { claimAuthor } from '../services/claim'
import { addComment, deleteComment, editComment } from '../services/comments'
import { missingSettings } from '../services/google'
import { createGuest, renameGuest } from '../services/guests'
import { setReaction } from '../services/reactions'
import { createSession, endSession, findViewer, spendCode, type Viewer } from '../services/sessions'
import {
  createThread,
  deleteThread,
  getThread,
  listThreads,
  moveThread,
  refreshSpot,
  reopenThread,
  resolveThread,
  saveResolvedChanges,
  type ThreadFilter,
} from '../services/threads'
import { getUser } from '../services/users'

const ListLimit = z
  .string()
  .regex(/^\d{1,3}$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(500))

type Ctx = Context<{ Bindings: Env; Variables: GateVariables }>

function signedIn(c: Ctx): Viewer {
  const viewer = c.get('viewer')
  if (!viewer) throw new Error('a write route ran without a viewer')
  return viewer
}

const userActor = (c: Ctx): Actor => {
  const { userId, name, picture, isOwner, guest } = signedIn(c)
  return { kind: 'user', userId, name, picture, isOwner, guest }
}

async function viewerAuthor(c: Ctx): Promise<{ authorId: string } | undefined> {
  const viewer = c.get('viewer')
  const author = viewer && (await findUserAuthor(c.env, c.get('project').id, viewer.userId))
  return author ? { authorId: author.id } : undefined
}

const toMe = (authorId: string, viewer: Viewer): Me => ({
  id: authorId,
  name: viewer.name,
  picture: viewer.picture,
  isOwner: viewer.isOwner,
  isBlocked: viewer.isBlocked,
  guest: viewer.guest,
})

function signInSetup(env: Env): 'guest' | 'ready' | 'unavailable' {
  if (reviewerMode(env) === 'guests') return 'guest'
  return missingSettings(env).length === 0 ? 'ready' : 'unavailable'
}

export const publicRoutes = new Hono<{ Bindings: Env; Variables: GateVariables }>()

publicRoutes.use('*', gate)

publicRoutes.get('/boot', async (c) => {
  const { id, name } = c.get('project')
  const viewer = c.get('viewer')
  const author = viewer && (await findUserAuthor(c.env, id, viewer.userId))
  return c.json({
    project: { id, name },
    me: author ? toMe(author.id, viewer) : null,
    signIn: signInSetup(c.env),
  })
})

publicRoutes.post('/session', async (c) => {
  const parsed = SessionInput.safeParse(await c.req.json().catch(() => undefined))
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
  const project = c.get('project')
  const origin = c.req.header('Origin') ?? ''
  const userId = await spendCode(c.env, { ...parsed.data, projectId: project.id, origin })
  const user = userId && (await getUser(c.env, userId))
  if (!user) return c.json({ error: 'invalid_input' }, 400)
  const author = await claimAuthor(c.env, {
    projectId: project.id,
    deviceId: c.get('deviceId'),
    user,
  })
  const sessionKey = await createSession(c.env, { userId, projectId: project.id, origin })
  const viewer = await findViewer(c.env, sessionKey, project, origin)
  if (!viewer) throw new Error('new session has no viewer')
  return c.json({ sessionKey, me: toMe(author.id, viewer) })
})

publicRoutes.delete('/session', async (c) => {
  await endSession(c.env, c.req.header('X-Tack-Session-Key') ?? '')
  return c.body(null, 204)
})

publicRoutes.post('/guest', async (c) => {
  // The gate lets people through who signed in with Google.
  if (reviewerMode(c.env) !== 'guests') return c.json({ error: 'sign_in_required' }, 403)
  const parsed = GuestInput.safeParse(await c.req.json().catch(() => undefined))
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
  return c.json(
    await createGuest(c.env, {
      projectId: c.get('project').id,
      deviceId: c.get('deviceId'),
      origin: c.req.header('Origin') ?? '',
      name: parsed.data.name,
    }),
  )
})

publicRoutes.patch('/guest', (c) =>
  guarded(c, async () => {
    const viewer = signedIn(c)
    if (!viewer.guest) throw notYours()
    const parsed = GuestInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
    const { name } = parsed.data
    await renameGuest(c.env, viewer.userId, name)
    const author = await viewerAuthor(c)
    if (!author) throw new Error('a guest has no author')
    return c.json(toMe(author.authorId, { ...viewer, name }))
  }),
)

publicRoutes.post('/threads', async (c) => {
  const body = await c.req.json().catch(() => undefined)
  const parsed = NewThreadInput.safeParse(body)
  if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)

  const project = c.get('project')
  if (!originAllowed(new URL(parsed.data.pageUrl).origin, project.allowedOrigins)) {
    return c.json({ error: 'invalid_input' }, 400)
  }

  const thread = await createThread(c.env, project, userActor(c), parsed.data)
  return c.json(thread, 201)
})

publicRoutes.get('/threads', async (c) => {
  const { status, path, kind, limit } = c.req.query()
  const filter: ThreadFilter = {}
  if (status !== undefined) {
    if (status !== 'open' && status !== 'resolved' && status !== 'all') {
      return c.json({ error: 'invalid_input' }, 400)
    }
    filter.status = status
  }
  if (kind !== undefined) {
    const parsed = Kind.safeParse(kind)
    if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
    filter.kind = parsed.data
  }
  if (limit !== undefined) {
    const parsed = ListLimit.safeParse(limit)
    if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
    filter.limit = parsed.data
  }
  if (path) filter.pagePath = path
  return c.json({ threads: await listThreads(c.env, c.get('project').id, filter) })
})

publicRoutes.get('/threads/:id', async (c) => {
  const project = c.get('project')
  const thread = await getThread(c.env, project.id, c.req.param('id'), await viewerAuthor(c))
  if (!thread) return c.json({ error: 'not_found' }, 404)
  return c.json(thread)
})

async function optionalJson(c: Ctx): Promise<unknown> {
  const text = await c.req.text()
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

async function guarded(c: Ctx, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run()
  } catch (e) {
    if (e instanceof ServiceError) return c.json({ error: e.code }, e.status)
    throw e
  }
}

const ownerOnly = (c: Ctx, run: () => Promise<Response>) =>
  guarded(c, async () => {
    if (!c.get('viewer')?.isOwner) throw notYours()
    return run()
  })

publicRoutes.get('/people/:id', (c) =>
  ownerOnly(c, async () => c.json(await getPerson(c.env, c.get('project'), c.req.param('id')))),
)

publicRoutes.get('/blocks', (c) =>
  ownerOnly(c, async () => c.json({ blocked: await listBlocked(c.env, c.get('project')) })),
)

publicRoutes.post('/blocks', (c) =>
  ownerOnly(c, async () => {
    const parsed = BlockInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input' }, 400)
    await blockAuthor(c.env, c.get('project'), parsed.data.authorId, signedIn(c).userId)
    return c.body(null, 204)
  }),
)

publicRoutes.delete('/blocks/:userId', (c) =>
  ownerOnly(c, async () => {
    await unblock(c.env, c.get('project'), c.req.param('userId'))
    return c.body(null, 204)
  }),
)

publicRoutes.post('/threads/:id/comments', (c) =>
  guarded(c, async () => {
    const parsed = NewCommentInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
    const comment = await addComment(
      c.env,
      c.get('project'),
      userActor(c),
      c.req.param('id'),
      parsed.data.body,
    )
    return c.json(comment, 201)
  }),
)

publicRoutes.patch('/comments/:id', (c) =>
  guarded(c, async () => {
    const parsed = EditCommentInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
    const comment = await editComment(
      c.env,
      c.get('project'),
      userActor(c),
      c.req.param('id'),
      parsed.data.body,
    )
    return c.json(comment)
  }),
)

publicRoutes.delete('/comments/:id', (c) =>
  guarded(c, async () => {
    await deleteComment(c.env, c.get('project'), userActor(c), c.req.param('id'))
    return c.body(null, 204)
  }),
)

publicRoutes.delete('/threads/:id', (c) =>
  guarded(c, async () => {
    await deleteThread(c.env, c.get('project'), userActor(c), c.req.param('id'))
    return c.body(null, 204)
  }),
)

publicRoutes.patch('/threads/:id/position', (c) =>
  guarded(c, async () => {
    const body = await c.req.json().catch(() => undefined)
    const project = c.get('project')
    const id = c.req.param('id')
    const refresh = RefreshSpotInput.safeParse(body)
    if (refresh.success) {
      await refreshSpot(c.env, project, id, refresh.data)
      return c.body(null, 204)
    }
    const move = MoveThreadInput.safeParse(body)
    if (!move.success) return c.json({ error: 'invalid_input', issues: move.error.issues }, 400)
    if (!originAllowed(new URL(move.data.pageUrl).origin, project.allowedOrigins)) {
      return c.json({ error: 'invalid_input' }, 400)
    }
    const thread = await moveThread(c.env, project, id, move.data, await viewerAuthor(c))
    return c.json(thread)
  }),
)

publicRoutes.post('/threads/:id/resolve', (c) =>
  guarded(c, async () => {
    const parsed = ResolveThreadInput.safeParse(await optionalJson(c))
    if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
    const thread = await resolveThread(
      c.env,
      c.get('project'),
      userActor(c),
      c.req.param('id'),
      parsed.data,
    )
    return c.json(thread)
  }),
)

publicRoutes.post('/threads/:id/reopen', (c) =>
  guarded(c, async () => {
    if ((await optionalJson(c)) === undefined) return c.json({ error: 'invalid_input' }, 400)
    const thread = await reopenThread(c.env, c.get('project'), userActor(c), c.req.param('id'))
    return c.json(thread)
  }),
)

publicRoutes.put('/threads/:id/resolved-changes', (c) =>
  guarded(c, async () => {
    const parsed = SaveChangesInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
    const thread = await saveResolvedChanges(
      c.env,
      c.get('project'),
      c.req.param('id'),
      parsed.data.changes,
    )
    return c.json(thread)
  }),
)

publicRoutes.put('/comments/:id/reactions', (c) =>
  guarded(c, async () => {
    const parsed = ReactionInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
    const comment = await setReaction(
      c.env,
      c.get('project'),
      userActor(c),
      c.req.param('id'),
      parsed.data.emoji,
      true,
    )
    return c.json(comment)
  }),
)

publicRoutes.delete('/comments/:id/reactions', (c) =>
  guarded(c, async () => {
    const parsed = RemoveReactionInput.safeParse(await c.req.json().catch(() => undefined))
    if (!parsed.success) return c.json({ error: 'invalid_input', issues: parsed.error.issues }, 400)
    const comment = await setReaction(
      c.env,
      c.get('project'),
      userActor(c),
      c.req.param('id'),
      parsed.data.emoji,
      false,
    )
    return c.json(comment)
  }),
)
