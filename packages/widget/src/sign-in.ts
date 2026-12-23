import { safe } from './sync'

export type SignInFailure = 'blocked' | 'cancelled' | 'failed' | 'replaced' | 'insecure'
export type SignInResult =
  { ok: true; code: string; secret: string } | { ok: false; reason: SignInFailure }

const WINDOW_NAME = 'tack-sign-in'
const WINDOW_FEATURES = 'popup,width=480,height=640'

let finishCurrent: ((result: SignInResult) => void) | null = null

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

async function challengeFor(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return base64Url(new Uint8Array(digest))
}

function readResult(data: unknown, secret: string): SignInResult | null {
  if (data === null || typeof data !== 'object') return null
  const { type, code, reason } = data as Record<string, unknown>
  if (type === 'tack:signed-in' && typeof code === 'string') return { ok: true, code, secret }
  if (type !== 'tack:sign-in-failed') return null
  return { ok: false, reason: reason === 'cancelled' ? 'cancelled' : 'failed' }
}

export function cancelSignIn(): void {
  finishCurrent?.({ ok: false, reason: 'replaced' })
}

export function openSignIn(input: { apiBase: string; projectKey: string }): Promise<SignInResult> {
  cancelSignIn()
  if (!crypto.subtle) return Promise.resolve({ ok: false, reason: 'insecure' })
  const win = window.open('about:blank', WINDOW_NAME, WINDOW_FEATURES)
  if (!win) return Promise.resolve({ ok: false, reason: 'blocked' })

  const secret = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const { origin: apiOrigin } = new URL(input.apiBase)

  return new Promise((resolve) => {
    const onMessage = safe((event: MessageEvent) => {
      if (event.origin !== apiOrigin || event.source !== win) return
      const result = readResult(event.data, secret)
      if (result) finish(result)
    })
    function finish(result: SignInResult) {
      window.removeEventListener('message', onMessage)
      if (finishCurrent === finish) finishCurrent = null
      resolve(result)
    }
    finishCurrent = finish
    window.addEventListener('message', onMessage)

    challengeFor(secret)
      .then((challenge) => {
        if (finishCurrent !== finish) return
        const url = new URL('/auth/google/start', input.apiBase)
        url.search = new URLSearchParams({
          key: input.projectKey,
          origin: location.origin,
          challenge,
        }).toString()
        win.location.href = url.toString()
      })
      .catch(() => finish({ ok: false, reason: 'failed' }))
  })
}
