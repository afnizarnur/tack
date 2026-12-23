import type {
  Comment,
  Me,
  MoveThreadInput,
  NewThreadInput,
  ReactionEmoji,
  RefreshSpotInput,
  SessionInput,
  ThreadDetail,
  ThreadSummary,
} from '@tack/shared'
import type { Config } from './config'

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

const REQUEST_TIMEOUT_MS = 15000
export const LIST_LIMIT = 500

function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new ApiError(0, 'network'))
    }, REQUEST_TIMEOUT_MS)
  })
  return Promise.race([work(controller.signal), timeout]).finally(() => clearTimeout(timer))
}

export type SignInSetup = 'ready' | 'unavailable'

export type BlockedPerson = {
  userId: string
  name: string
  picture: string | null
  email: string
}

export type BootResponse = {
  project: { id: string; name: string }
  me: Me | null
  signIn: SignInSetup
}

export function createApi(
  config: Config,
  reviewCode: string,
  deviceId: string,
  session: () => string | null = () => null,
) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      'X-Tack-Key': config.projectKey,
      'X-Tack-Review': reviewCode,
      'X-Tack-Device': deviceId,
    }
    const key = session()
    if (key) headers['X-Tack-Session'] = key
    const init: RequestInit = { method, headers, credentials: 'omit' }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    return withTimeout(async (signal) => {
      let res: Response
      try {
        res = await fetch(`${config.apiBase}/v1${path}`, { ...init, signal })
      } catch {
        throw new ApiError(0, 'network')
      }
      if (res.status === 204) return undefined as T
      let data: unknown
      try {
        data = await res.json()
      } catch {
        throw new ApiError(res.status, 'bad_response')
      }
      if (!res.ok) {
        const code = (data as { error?: unknown } | null)?.error
        throw new ApiError(res.status, typeof code === 'string' ? code : 'bad_response')
      }
      return data as T
    })
  }

  const id = encodeURIComponent

  return {
    boot: () => request<BootResponse>('GET', '/boot'),
    startSession: (input: SessionInput) =>
      request<{ sessionKey: string; me: Me }>('POST', '/session', input),
    endSession: () => request<void>('DELETE', '/session'),
    listThreads: async (status: 'open' | 'resolved' | 'all') =>
      (
        await request<{ threads: ThreadSummary[] }>(
          'GET',
          `/threads?status=${status}&limit=${LIST_LIMIT}`,
        )
      ).threads,
    person: (authorId: string) =>
      request<{ id: string; name: string; email: string }>('GET', `/people/${id(authorId)}`),
    blocked: async () => (await request<{ blocked: BlockedPerson[] }>('GET', '/blocks')).blocked,
    block: (authorId: string) => request<void>('POST', '/blocks', { authorId }),
    unblock: (userId: string) => request<void>('DELETE', `/blocks/${id(userId)}`),
    getThread: (threadId: string) => request<ThreadDetail>('GET', `/threads/${id(threadId)}`),
    createThread: (input: NewThreadInput) => request<ThreadDetail>('POST', '/threads', input),
    move: (threadId: string, input: MoveThreadInput) =>
      request<ThreadDetail>('PATCH', `/threads/${id(threadId)}/position`, input),
    refreshSpot: (threadId: string, input: RefreshSpotInput) =>
      request<void>('PATCH', `/threads/${id(threadId)}/position`, input),
    reply: (threadId: string, body: string) =>
      request<Comment>('POST', `/threads/${id(threadId)}/comments`, { body }),
    editComment: (commentId: string, body: string) =>
      request<Comment>('PATCH', `/comments/${id(commentId)}`, { body }),
    deleteComment: (commentId: string) => request<void>('DELETE', `/comments/${id(commentId)}`),
    deleteThread: (threadId: string) => request<void>('DELETE', `/threads/${id(threadId)}`),
    resolve: (threadId: string) =>
      request<ThreadDetail>('POST', `/threads/${id(threadId)}/resolve`, {}),
    reopen: (threadId: string) =>
      request<ThreadDetail>('POST', `/threads/${id(threadId)}/reopen`, {}),
    react: (commentId: string, emoji: ReactionEmoji, on: boolean) =>
      request<Comment>(on ? 'PUT' : 'DELETE', `/comments/${id(commentId)}/reactions`, { emoji }),
  }
}
