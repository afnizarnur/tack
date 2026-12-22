import type { Config } from './config'

export function readConfig(script: HTMLScriptElement): Config | null {
  const projectKey = script.dataset.tackKey
  if (!projectKey) return null
  return {
    apiBase: new URL(script.src).origin,
    projectKey,
    deployVersion: script.dataset.tackVersion ?? null,
    shortcut: script.dataset.tackShortcut !== 'off',
  }
}

function decodeKey(segment: string): string {
  const key = segment.split('=')[0].replace(/\+/g, ' ')
  try {
    return decodeURIComponent(key)
  } catch {
    return key
  }
}

function decodeValue(segment: string): string {
  const at = segment.indexOf('=')
  if (at < 0) return ''
  const value = segment.slice(at + 1).replace(/\+/g, ' ')
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function takeReviewCode(href: string): { code: string | null; cleanHref: string } {
  const hashAt = href.indexOf('#')
  const hash = hashAt < 0 ? '' : href.slice(hashAt)
  const beforeHash = hashAt < 0 ? href : href.slice(0, hashAt)
  const queryAt = beforeHash.indexOf('?')
  if (queryAt < 0) return { code: null, cleanHref: href }
  const base = beforeHash.slice(0, queryAt)
  const segments = beforeHash.slice(queryAt + 1).split('&')
  const reviews = segments.filter((segment) => decodeKey(segment) === 'review')
  const code = reviews.map(decodeValue).find((value) => value !== '') ?? null
  if (code === null) return { code: null, cleanHref: href }
  const kept = segments.filter((segment) => decodeKey(segment) !== 'review')
  return { code, cleanHref: `${base}${kept.length ? `?${kept.join('&')}` : ''}${hash}` }
}

export function shouldLoad(storedCode: string | null, urlCode: string | null): string | null {
  return urlCode ?? storedCode
}

export function moveStetStorage(storage: Storage): void {
  const old = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
    (key): key is string => !!key && key.startsWith('stet:'),
  )
  for (const key of old) {
    const renamed = key.replace('stet:', 'tack:')
    const value = storage.getItem(key)
    if (value !== null && storage.getItem(renamed) === null) storage.setItem(renamed, value)
    storage.removeItem(key)
  }
}
