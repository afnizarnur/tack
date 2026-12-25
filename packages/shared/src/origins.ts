const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

const WILDCARD = /^[a-z0-9-]+$/

// Not one big regular expression: with many "*" it would try every way to split the name.
function matches(origin: string, pattern: string): boolean {
  const [start, ...parts] = pattern.split('*')
  const end = parts.pop()
  if (end === undefined) return origin === pattern
  if (!origin.startsWith(start) || !origin.endsWith(end)) return false
  let at = start.length
  for (const part of parts) {
    // Each "*" stands for at least one character, so the next part starts after it.
    const found = origin.indexOf(part, at + 1)
    if (found < 0 || !WILDCARD.test(origin.slice(at, found))) return false
    at = found + part.length
  }
  return WILDCARD.test(origin.slice(at, Math.max(at, origin.length - end.length)))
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
  return patterns.some((pattern) => matches(origin, pattern))
}

export function isLocalAddress(url: string): boolean {
  const { hostname } = new URL(url)
  return LOCAL_HOSTS.has(hostname) || hostname === '[::1]' || hostname.endsWith('.localhost')
}
