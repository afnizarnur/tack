const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

function patternToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[a-z0-9-]+')
  return new RegExp(`^${source}$`)
}

export function validOriginPattern(pattern: string): boolean {
  if (pattern.includes('**')) return false
  const host = pattern.replace(/^https?:\/\//, '').replace(/:\d+$/, '')
  const labels = host.split('.')
  if (labels.length < 2) return !host.includes('*')
  return !labels.slice(-2).some((label) => label.includes('*'))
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

export function isLocalAddress(url: string): boolean {
  const { hostname } = new URL(url)
  return LOCAL_HOSTS.has(hostname) || hostname === '[::1]' || hostname.endsWith('.localhost')
}
