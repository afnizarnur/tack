const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

function patternToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[a-z0-9-]+')
  return new RegExp(`^${source}$`)
}

export function originAllowed(origin: string, patterns: string[]): boolean {
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (LOCAL_HOSTS.has(parsed.hostname)) return true
  return patterns.some((pattern) => patternToRegExp(pattern).test(origin))
}
