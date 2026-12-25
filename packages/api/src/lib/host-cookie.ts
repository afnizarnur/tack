import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HOST_SESSION_SECONDS } from '../services/host'
import type { Ctx } from './page'

export type AdminNotice =
  | 'cancelled'
  | 'failed'
  | 'not-host'
  | 'signed-out'
  | 'signed-out-first'
  | 'invite-cancelled'
  | 'token-ended'
  | 'paused'
  | 'resumed'

export const adminUrl = (notice?: AdminNotice) => (notice ? `/admin?notice=${notice}` : '/admin')

// "__Host-" ties the cookie to this exact address, so a prototype on a sister subdomain cannot set
// it. Browsers only take that name over https, which local work does not have.
function cookie(c: Ctx) {
  const secure = new URL(c.req.url).protocol === 'https:'
  return { name: secure ? '__Host-tack_admin' : 'tack_admin', secure }
}

export function keepHostSession(c: Ctx, key: string) {
  const { name, secure } = cookie(c)
  setCookie(c, name, key, {
    path: '/',
    httpOnly: true,
    // Not Strict: the way back from Google would then arrive without it.
    sameSite: 'Lax',
    secure,
    maxAge: HOST_SESSION_SECONDS,
  })
}

export const hostSessionKey = (c: Ctx): string => getCookie(c, cookie(c).name) ?? ''

export function dropHostSession(c: Ctx) {
  const { name, secure } = cookie(c)
  deleteCookie(c, name, { path: '/', secure })
}
