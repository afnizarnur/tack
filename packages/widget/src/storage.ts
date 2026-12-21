const memory = new Map<string, string>()

const DEVICE_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function read(key: string): string | null {
  const kept = memory.get(key)
  if (kept !== undefined) return kept
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
    memory.delete(key)
  } catch {
    memory.set(key, value)
  }
}

function remove(key: string): void {
  memory.delete(key)
  try {
    localStorage.removeItem(key)
  } catch {}
}

function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID().toLowerCase()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function deviceId(): string {
  const existing = read('stet:device')
  if (existing && DEVICE_ID.test(existing)) return existing.toLowerCase()
  const id = randomUuid()
  write('stet:device', id)
  return id
}

export function name(): string | null {
  return read('stet:name')
}

export function setName(value: string): void {
  const trimmed = value.trim().slice(0, 60).trim()
  if (trimmed) write('stet:name', trimmed)
}

export function reviewCode(key: string): string | null {
  return read(`stet:review:${key}`)
}

export function setReviewCode(key: string, code: string): void {
  write(`stet:review:${key}`, code)
}

export function clearReviewCode(key: string): void {
  remove(`stet:review:${key}`)
}

export function seen(key: string): Record<string, number> {
  const raw = read(`stet:seen:${key}`)
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as Record<string, number>
  } catch {
    return {}
  }
}

export function pruneSeen(key: string, keep: Set<string>): Record<string, number> {
  const current = seen(key)
  const kept = Object.fromEntries(Object.entries(current).filter(([id]) => keep.has(id)))
  if (Object.keys(kept).length < Object.keys(current).length) {
    write(`stet:seen:${key}`, JSON.stringify(kept))
  }
  return kept
}

export function markSeen(key: string, threadId: string, lastActivityAt: number): void {
  write(`stet:seen:${key}`, JSON.stringify({ ...seen(key), [threadId]: lastActivityAt }))
}
