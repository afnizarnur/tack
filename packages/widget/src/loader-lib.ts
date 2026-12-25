import type { Config } from './config'

// Not from the index of the package, which would bring zod into the loader.
export { takeReviewCode, takeThreadId } from '@tack/shared/review-link'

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
