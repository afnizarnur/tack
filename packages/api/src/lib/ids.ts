const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function random(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  let out = ''
  for (const b of bytes) out += ALPHABET[b & 63]
  return out
}

export const newId = (): string => crypto.randomUUID()
export const newKey = (): string => `pk_${random(24)}`
export const newReviewCode = (): string => random(16)
export const newToken = (): string => `tack_${random(43)}`
// Its own prefix, so a Worker from before invites refuses it instead of opening every project.
export const newSpaceToken = (): string => `tackspace_${random(43)}`
// Hex, because chat apps drop a trailing "-" or "_" from links.
export const newInviteCode = (): string => hex(crypto.getRandomValues(new Uint8Array(24)))
export const newSessionKey = (): string => `ts_${random(43)}`
export const newSecret = (): string => random(43)

const hex = (bytes: Uint8Array): string =>
  [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return hex(new Uint8Array(digest))
}

export async function base64UrlSha256(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}
