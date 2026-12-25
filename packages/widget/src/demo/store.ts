import type {
  Comment,
  Me,
  MoveThreadInput,
  NewThreadInput,
  Person,
  ReactionEmoji,
  RefreshSpotInput,
  ThreadDetail,
  ThreadEvent,
  ThreadSummary,
} from '@tack/shared'
import { pagePath } from '@tack/shared/page-path'
import { sizeLabel } from '@tack/shared/size'
import { toggleReaction } from '../thread'

const YOU: Person = {
  id: 'demo-you',
  name: 'You',
  isAgent: false,
  picture: null,
  signedIn: true,
  guest: false,
}
const ME: Me = {
  id: YOU.id,
  name: YOU.name,
  picture: null,
  isOwner: false,
  isBlocked: false,
  guest: false,
}
const MAX_BODY = 5000

type Body = Partial<NewThreadInput & MoveThreadInput & RefreshSpotInput> & { emoji?: ReactionEmoji }
type Route = (id: string, body: Body, query: URLSearchParams) => unknown
export type Answer = { status: number; body?: unknown }

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code)
  }
}

function refuse(status: number, code: string): never {
  throw new Refusal(status, code)
}

function toSummary({ comments, events: _events, ...thread }: ThreadDetail): ThreadSummary {
  const { text, values } = thread.element
  return {
    ...thread,
    element: { text, values },
    firstComment: comments[0] ?? null,
    latestComment: comments.at(-1) ?? null,
  }
}

function bodyOf({ body }: Body): string {
  const text = typeof body === 'string' ? body.trim() : ''
  return text && text.length <= MAX_BODY ? text : refuse(400, 'invalid_input')
}

export function createStore(initial: ThreadDetail[]) {
  let threads = initial
  let made = 0
  const newId = () => `demo-${++made}`

  const threadOf = (id: string) => threads.find((t) => t.id === id) ?? refuse(404, 'not_found')

  function commentOf(id: string): { thread: ThreadDetail; comment: Comment } {
    for (const thread of threads) {
      const comment = thread.comments.find((c) => c.id === id)
      if (comment) return { thread, comment }
    }
    return refuse(404, 'not_found')
  }

  function ownCommentOf(id: string) {
    const found = commentOf(id)
    return found.comment.mine ? found : refuse(403, 'not_yours')
  }

  function record(thread: ThreadDetail, type: ThreadEvent['type']): number {
    const createdAt = Date.now()
    thread.lastActivityAt = createdAt
    thread.commentCount = thread.comments.length
    thread.events.push({ id: newId(), type, actor: YOU, createdAt })
    return createdAt
  }

  function addComment(thread: ThreadDetail, body: string): Comment {
    const comment: Comment = {
      id: newId(),
      threadId: thread.id,
      author: YOU,
      body,
      createdAt: Date.now(),
      editedAt: null,
      mine: true,
      reactions: [],
    }
    thread.comments.push(comment)
    return comment
  }

  function setStatus(id: string, status: ThreadDetail['status']): ThreadDetail {
    const thread = threadOf(id)
    const resolved = status === 'resolved'
    if (thread.status === status) refuse(409, resolved ? 'already_resolved' : 'not_resolved')
    const at = record(thread, resolved ? 'resolved' : 'reopened')
    thread.status = status
    thread.resolvedBy = resolved ? YOU : null
    thread.resolvedAt = resolved ? at : null
    return thread
  }

  function place({ pageUrl, anchor, element, viewport }: Body) {
    if (!pageUrl || !anchor || !element || !viewport) return refuse(400, 'invalid_input')
    const size = sizeLabel(viewport.width)
    return { pageUrl, pagePath: pagePath(pageUrl), anchor, element, viewport, size }
  }

  function createThread(input: Body): ThreadDetail {
    const body = bodyOf(input)
    const now = Date.now()
    const thread: ThreadDetail = {
      ...place(input),
      id: newId(),
      theme: input.theme ?? 'light',
      deployVersion: input.deployVersion ?? null,
      kind: input.kind ?? null,
      status: 'open',
      createdBy: YOU,
      createdAt: now,
      resolvedBy: null,
      resolvedAt: null,
      resolvedVersion: null,
      resolvedChanges: null,
      commentCount: 1,
      lastActivityAt: now,
      comments: [],
      events: [],
    }
    addComment(thread, body)
    record(thread, 'created')
    threads.push(thread)
    return thread
  }

  function refreshSpot({ anchor }: ThreadDetail, { spot, was }: Body): void {
    const same =
      anchor.selector === was?.selector &&
      anchor.offsetX === was.offsetX &&
      anchor.offsetY === was.offsetY
    if (!same) refuse(409, 'moved')
    anchor.spot = spot
  }

  function deleteComment(id: string): void {
    const { thread, comment } = ownCommentOf(id)
    thread.comments = thread.comments.filter((c) => c !== comment)
    record(thread, 'deleted')
    if (thread.comments.length === 0) threads = threads.filter((t) => t !== thread)
  }

  const react =
    (on: boolean): Route =>
    (id, { emoji }) => {
      const { comment } = commentOf(id)
      if (!emoji) refuse(400, 'invalid_input')
      comment.reactions = toggleReaction(comment.reactions, emoji, on, YOU.name)
      return comment
    }

  const routes: Record<string, Route> = {
    'GET /boot': () => ({
      project: { id: 'demo', name: 'Demo' },
      me: ME,
      signIn: 'unavailable',
    }),
    'DELETE /session': () => undefined,
    'GET /threads': (_id, _body, query) => {
      const status = query.get('status') ?? 'open'
      return {
        threads: threads
          .filter((t) => status === 'all' || t.status === status)
          .reverse()
          .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
          .map(toSummary),
      }
    },
    'POST /threads': (_id, body) => createThread(body),
    'GET /threads/:id': threadOf,
    'DELETE /threads/:id': (id) => {
      const thread = threadOf(id)
      if (thread.createdBy !== YOU) refuse(403, 'not_yours')
      threads = threads.filter((t) => t !== thread)
    },
    'POST /threads/:id/comments': (id, body) => {
      const thread = threadOf(id)
      const comment = addComment(thread, bodyOf(body))
      record(thread, 'replied')
      return comment
    },
    'POST /threads/:id/resolve': (id) => setStatus(id, 'resolved'),
    'POST /threads/:id/reopen': (id) => setStatus(id, 'open'),
    'PATCH /threads/:id/position': (id, body) => {
      const thread = threadOf(id)
      return body.was ? refreshSpot(thread, body) : Object.assign(thread, place(body))
    },
    'PATCH /comments/:id': (id, body) => {
      const { thread, comment } = ownCommentOf(id)
      comment.body = bodyOf(body)
      comment.editedAt = record(thread, 'edited')
      return comment
    },
    'DELETE /comments/:id': deleteComment,
    'PUT /comments/:id/reactions': react(true),
    'DELETE /comments/:id/reactions': react(false),
  }

  return function answer(method: string, target: string, json?: unknown): Answer {
    try {
      const { pathname, searchParams } = new URL(target, 'http://demo')
      const [, kind, id = '', action] = pathname.split('/')
      const pattern = `/${kind}${id && '/:id'}${action ? `/${action}` : ''}`
      const route = routes[`${method} ${pattern}`] ?? refuse(404, 'not_found')
      const input = typeof json === 'string' ? JSON.parse(json) : {}
      const body = route(decodeURIComponent(id), input, searchParams)
      return body === undefined ? { status: 204 } : { status: 200, body }
    } catch (e) {
      if (e instanceof Refusal) return { status: e.status, body: { error: e.code } }
      return { status: 500, body: { error: 'internal_error' } }
    }
  }
}
