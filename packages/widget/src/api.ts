import type {
  Comment,
  MoveThreadInput,
  NewThreadInput,
  Person,
  ReactionEmoji,
  RefreshSpotInput,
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

export type BootResponse = {
  project: { id: string; name: string }
  author: { id: string; name: string } | null
}

export function createApi(config: Config, reviewCode: string, deviceId: string) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      'X-Tack-Key': config.projectKey,
      'X-Tack-Review': reviewCode,
      'X-Tack-Device': deviceId,
    }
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
  const optionalName = (authorName?: string) => (authorName ? { authorName } : {})

  return {
    rename: (authorName: string) => request<Person>('PATCH', '/me', { authorName }),
    boot: () => request<BootResponse>('GET', '/boot'),
    listThreads: async (status: 'open' | 'resolved' | 'all') =>
      (
        await request<{ threads: ThreadSummary[] }>(
          'GET',
          `/threads?status=${status}&limit=${LIST_LIMIT}`,
        )
      ).threads,
    getThread: (threadId: string) => request<ThreadDetail>('GET', `/threads/${id(threadId)}`),
    createThread: (input: NewThreadInput) => request<ThreadDetail>('POST', '/threads', input),
    move: (threadId: string, input: MoveThreadInput) =>
      request<ThreadDetail>('PATCH', `/threads/${id(threadId)}/position`, input),
    refreshSpot: (threadId: string, input: RefreshSpotInput) =>
      request<void>('PATCH', `/threads/${id(threadId)}/position`, input),
    reply: (threadId: string, body: string, authorName: string) =>
      request<Comment>('POST', `/threads/${id(threadId)}/comments`, { body, authorName }),
    editComment: (commentId: string, body: string) =>
      request<Comment>('PATCH', `/comments/${id(commentId)}`, { body }),
    deleteComment: (commentId: string) => request<void>('DELETE', `/comments/${id(commentId)}`),
    deleteThread: (threadId: string) => request<void>('DELETE', `/threads/${id(threadId)}`),
    resolve: (threadId: string, authorName?: string) =>
      request<ThreadDetail>('POST', `/threads/${id(threadId)}/resolve`, optionalName(authorName)),
    reopen: (threadId: string, authorName?: string) =>
      request<ThreadDetail>('POST', `/threads/${id(threadId)}/reopen`, optionalName(authorName)),
    react: (commentId: string, emoji: ReactionEmoji, on: boolean, authorName?: string) =>
      on
        ? request<Comment>('PUT', `/comments/${id(commentId)}/reactions`, {
            emoji,
            ...optionalName(authorName),
          })
        : request<Comment>('DELETE', `/comments/${id(commentId)}/reactions`, { emoji }),
  }
}
