import type { ThreadSummary } from '@tack/shared'
import { pagePath } from '@tack/shared/page-path'
import { ApiError } from './api'
import { stateKey } from './state-key'

const SYNC_INTERVAL_MS = 30_000
const FOCUS_GUARD_MS = 5_000
const FAILING_FOCUS_MS = 30_000
const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000]
const ROUTE_POLL_MS = 500
export const UNREACHABLE = "Can't reach Tack. Retrying."
export const MAX_LOGGED = 50
const BUGS_BEFORE_STATUS = 3

const logged = new Set<string>()

function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  } catch {
    return 'unknown'
  }
}

export function report(error: unknown): void {
  const message = messageOf(error)
  if (logged.size >= MAX_LOGGED || logged.has(message)) return
  logged.add(message)
  try {
    console.warn('[tack]', error)
  } catch {}
}

export function safe<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void {
  return (...args: A) => {
    try {
      const result = fn(...args)
      if (result instanceof Promise) result.catch(report)
    } catch (e) {
      report(e)
    }
  }
}

export function createTeardown() {
  const steps: (() => void)[] = []
  let done = false
  const runStep = safe((step: () => void) => step())
  return {
    add(step: () => void) {
      if (done) runStep(step)
      else steps.push(step)
    },
    run() {
      if (done) return
      done = true
      for (const step of steps.splice(0).reverse()) runStep(step)
    },
  }
}

const hidden = () => document.visibilityState === 'hidden'

function isRateLimited(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429
}

export function startSync(
  refresh: () => Promise<void>,
  opts: { intervalMs?: number } = {},
): () => void {
  const interval = opts.intervalMs ?? SYNC_INTERVAL_MS
  let stopped = false
  let running = false
  let failures = 0
  let lastEnd = performance.now()
  let timer: ReturnType<typeof setTimeout> | undefined

  const wait = () =>
    failures === 0 ? interval : BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1]

  function clear() {
    clearTimeout(timer)
    timer = undefined
  }

  function schedule() {
    clear()
    if (stopped || running || hidden()) return
    timer = setTimeout(tick, Math.max(0, wait() - (performance.now() - lastEnd)))
  }

  async function run() {
    if (stopped || running) return
    running = true
    clear()
    try {
      await refresh()
      failures = 0
    } catch (e) {
      failures = isRateLimited(e) ? Math.max(failures + 1, 2) : failures + 1
    }
    running = false
    lastEnd = performance.now()
    schedule()
  }

  const tick = safe(() => {
    timer = undefined
    if (!hidden()) return run()
  })

  const wake = safe(() => {
    if (stopped || running || hidden()) return
    const since = performance.now() - lastEnd
    const due = failures > 0 ? since >= FAILING_FOCUS_MS : since > FOCUS_GUARD_MS
    if (due) return run()
    schedule()
  })

  const onVisibility = safe(() => {
    if (hidden()) clear()
    else wake()
  })

  const onOnline = safe(() => {
    if (!stopped && !running && !hidden()) return run()
  })

  window.addEventListener('focus', wake)
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisibility)
  schedule()
  return () => {
    stopped = true
    clear()
    window.removeEventListener('focus', wake)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

// Unlike a refused review code, a pause can end, so the code is kept for the next visit.
export function isPaused(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && error.code === 'space_paused'
}

type FailureKind = 'bug' | 'forget' | 'paused' | 'rate' | 'retry'

function failureKind(error: unknown): FailureKind {
  if (!(error instanceof ApiError)) return 'bug'
  if (error.status === 401) return 'forget'
  if (error.status === 404 && error.code === 'unknown_project') return 'forget'
  if (isPaused(error)) return 'paused'
  if (error.status === 429) return 'rate'
  return 'retry'
}

export function createRefresher(
  run: () => Promise<unknown>,
  on: { end(): void; paused(): void; status(text: string | null): void },
): () => Promise<void> {
  let failures = 0
  let bugs = 0
  return async () => {
    try {
      await run()
    } catch (e) {
      const kind = failureKind(e)
      if (kind === 'bug') {
        report(e)
        if (++bugs >= BUGS_BEFORE_STATUS) on.status(UNREACHABLE)
        return
      }
      bugs = 0
      if (kind === 'forget') {
        on.end()
        return
      }
      if (kind === 'paused') {
        on.paused()
        return
      }
      if (kind === 'retry' && ++failures >= 2) on.status(UNREACHABLE)
      throw e
    }
    failures = 0
    bugs = 0
    on.status(null)
  }
}

const routeChecks = new Set<() => void>()

export function checkRoute(): void {
  for (const check of routeChecks) check()
}

export function pathOf(href: string): string {
  try {
    return pagePath(href)
  } catch {
    return ''
  }
}

export function watchRoute(onChange: (href: string) => void): () => void {
  let href = location.href
  let path = pathOf(href)
  let key = stateKey(href)
  let timer: ReturnType<typeof setInterval> | undefined

  const check = safe(() => {
    const next = location.href
    if (next === href) return
    href = next
    const nextPath = pathOf(next)
    const nextKey = stateKey(next)
    if (nextPath === path && nextKey === key) return
    path = nextPath
    key = nextKey
    onChange(next)
  })

  function poll() {
    if (hidden()) {
      clearInterval(timer)
      timer = undefined
    } else if (!timer) {
      timer = setInterval(check, ROUTE_POLL_MS)
    }
  }

  const onVisibility = safe(() => {
    check()
    poll()
  })

  window.addEventListener('popstate', check)
  window.addEventListener('hashchange', check)
  document.addEventListener('visibilitychange', onVisibility)
  routeChecks.add(check)
  poll()
  return () => {
    routeChecks.delete(check)
    clearInterval(timer)
    timer = undefined
    window.removeEventListener('popstate', check)
    window.removeEventListener('hashchange', check)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

export function mergeThreads(
  local: ThreadSummary[],
  server: ThreadSummary[],
  localIsNewer: (id: string) => boolean,
  capped = false,
): ThreadSummary[] {
  const byId = new Map(local.map((t) => [t.id, t]))
  const listed = new Set(server.map((t) => t.id))
  const unlisted = local.filter((t) => !listed.has(t.id))
  const added = unlisted.filter((t) => localIsNewer(t.id))
  const beyond = capped ? unlisted.filter((t) => !localIsNewer(t.id)) : []
  const merged = server.flatMap((t) => {
    if (!localIsNewer(t.id)) return [t]
    const kept = byId.get(t.id)
    return kept ? [kept] : []
  })
  return [...added, ...merged, ...beyond]
}
