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

/** An address to keep: no review code, no thread id, and no hash unless it is a route. */
export function cleanAddress(href: string): string {
  const clean = takeThreadId(takeReviewCode(href).cleanHref).cleanHref
  const hashAt = clean.indexOf('#')
  return hashAt < 0 || clean.startsWith('#/', hashAt) ? clean : clean.slice(0, hashAt)
}

export function withReviewCode(address: string, code: string): string {
  const hashAt = address.indexOf('#')
  const base = hashAt < 0 ? address : address.slice(0, hashAt)
  const hash = hashAt < 0 ? '' : address.slice(hashAt)
  return `${base}${base.includes('?') ? '&' : '?'}review=${encodeURIComponent(code)}${hash}`
}
