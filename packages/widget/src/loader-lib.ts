import type { Config } from './config'

export function readConfig(script: HTMLScriptElement): Config | null {
  const projectKey = script.dataset.stetKey
  if (!projectKey) return null
  return {
    apiBase: new URL(script.src).origin,
    projectKey,
    deployVersion: script.dataset.stetVersion ?? null,
    shortcut: script.dataset.stetShortcut !== 'off',
  }
}

export function takeReviewCode(href: string): { code: string | null; cleanHref: string } {
  const url = new URL(href)
  const code = url.searchParams.get('review') || null
  url.searchParams.delete('review')
  return { code, cleanHref: url.toString() }
}

export function shouldLoad(storedCode: string | null, urlCode: string | null): string | null {
  return urlCode ?? storedCode
}
