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

function takeParam(href: string, name: string): { value: string | null; cleanHref: string } {
  const hashAt = href.indexOf('#')
  const hash = hashAt < 0 ? '' : href.slice(hashAt)
  const beforeHash = hashAt < 0 ? href : href.slice(0, hashAt)
  const queryAt = beforeHash.indexOf('?')
  if (queryAt < 0) return { value: null, cleanHref: href }
  const base = beforeHash.slice(0, queryAt)
  const segments = beforeHash.slice(queryAt + 1).split('&')
  const found = segments.filter((segment) => decodeKey(segment) === name)
  const value = found.map(decodeValue).find((text) => text !== '') ?? null
  if (value === null) return { value: null, cleanHref: href }
  const kept = segments.filter((segment) => decodeKey(segment) !== name)
  return { value, cleanHref: `${base}${kept.length ? `?${kept.join('&')}` : ''}${hash}` }
}

export function takeReviewCode(href: string): { code: string | null; cleanHref: string } {
  const { value, cleanHref } = takeParam(href, 'review')
  return { code: value, cleanHref }
}

export function takeThreadId(href: string): { id: string | null; cleanHref: string } {
  const { value, cleanHref } = takeParam(href, 'tack')
  return { id: value, cleanHref }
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
