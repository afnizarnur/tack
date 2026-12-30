import { takeReviewCode, takeThreadId } from '../loader-lib'
import { askToPeek, DEMO_KEY as KEY } from './peek'
import { buildSamples, readConfig } from './samples'
import { createStore } from './store'

const LOOK = ['theme', 'mode', 'pin', 'avatar', 'sidebar', 'rows', 'motion', 'accent'] as const
const LEAVE_RETRY_MS = 20
const LEAVE_TRIES = 250

export type Look = Partial<Record<(typeof LOOK)[number], string>>

declare global {
  interface Window {
    tackDemo?: {
      setTheme(look: Look): Promise<void>
      openThread(name: string): Promise<boolean>
    }
  }
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function forget(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {}
}

const forgetSeen = () => forget(`tack:seen:${KEY}`)

function takeLinkedThread(): string | null {
  const { code, cleanHref: withoutCode } = takeReviewCode(location.href)
  if (code !== KEY) return null
  const { id, cleanHref } = takeThreadId(withoutCode)
  try {
    history.replaceState(history.state, '', cleanHref)
  } catch {}
  return id
}

const host = () => document.querySelector('tack-root')

function hostShown(): Promise<void> {
  return new Promise((resolve) => {
    if (host()) return resolve()
    const watch = new MutationObserver(() => {
      if (!host()) return
      watch.disconnect()
      resolve()
    })
    watch.observe(document.documentElement, { childList: true })
  })
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function start(script: HTMLScriptElement) {
  if (window.tackDemo || document.querySelector('script[data-tack-review]')) return
  const src = new URL('widget.js', script.src)
  const api = `${src.origin}/v1`
  forgetSeen()
  window.addEventListener('pagehide', forgetSeen)

  let linked = takeLinkedThread()
  const samples = buildSamples(readConfig(), location.href, Date.now())
  const answer = createStore(samples)
  if (!samples.some((t) => t.id === linked)) linked = null

  let wanted: DOMStringMap = { ...script.dataset }
  let shown: DOMStringMap | null = null
  let widget: HTMLScriptElement | null = null
  let leaving = false
  let switching: Promise<void> | null = null
  let signedOut = false

  function respond(target: string, init: RequestInit): Response {
    const method = init.method ?? 'GET'
    const { status, body } = leaving
      ? { status: 401, body: { error: 'demo_left' } }
      : answer(method, target, init.body)
    if (!leaving && method === 'DELETE' && target === '/session') {
      signedOut = true
      setTimeout(remount)
    }
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  }

  const pageFetch = window.fetch
  window.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
    const [input, init] = args
    const ours =
      typeof input === 'string' &&
      input.startsWith(`${api}/`) &&
      (init?.headers as Record<string, string> | undefined)?.['X-Tack-Key'] === KEY
    if (!ours || !init) return pageFetch.apply(this as Window, args)
    return Promise.resolve(respond(input.slice(api.length), init))
  } as typeof fetch

  function mount() {
    widget?.remove()
    shown = wanted
    const el = document.createElement('script')
    Object.assign(el.dataset, wanted, { tackKey: KEY, tackReview: KEY })
    if (linked) el.dataset.tackThread = linked
    linked = null
    // The widget keeps a device id for every project here, and only reads it as it starts.
    if (stored('tack:device') === null) el.onload = () => forget('tack:device')
    el.src = src.href
    document.head.append(el)
    widget = el
  }

  // The widget takes itself off the page when a refresh is refused, and "online" makes it refresh.
  async function leave() {
    leaving = true
    // A real Tack on the same page never leaves, so this stops asking after a while.
    for (let tries = 0; host() && tries < LEAVE_TRIES; tries++) {
      window.dispatchEvent(new Event('online'))
      await pause(LEAVE_RETRY_MS)
    }
    leaving = false
  }

  async function swap() {
    do {
      await hostShown()
      await leave()
      mount()
      await hostShown()
    } while (shown !== wanted)
  }

  function remount(): Promise<void> {
    switching ??= swap().finally(() => {
      switching = null
    })
    return switching
  }

  window.tackDemo = {
    setTheme(look) {
      const next = { ...wanted }
      for (const name of LOOK) {
        const attribute = `tack${name[0].toUpperCase()}${name.slice(1)}`
        delete next[attribute]
        if (look[name]) next[attribute] = look[name]
      }
      wanted = next
      return remount()
    },
    async openThread(name) {
      await (switching ?? hostShown())
      const shownHost = host()
      return !!shownHost && !signedOut && askToPeek(shownHost, name)
    },
  }
  mount()
}

const script = document.currentScript as HTMLScriptElement | null

try {
  if (script?.src) start(script)
} catch {}
