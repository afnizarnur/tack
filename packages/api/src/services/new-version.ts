import type { Env } from '../env'

const RELEASES = 'https://github.com/afnizarnur/tack/releases'
const WAIT_MS = 1500

export const releasePage = (version: string) => `${RELEASES}/tag/${version}`

function parts(version: string): number[] | null {
  const found = /^v(\d+)\.(\d+)\.(\d+)$/.exec(version)
  return found?.slice(1).map(Number) ?? null
}

/** False when either one is not a version, such as v0.6.0. */
export function isNewer(latest: string, own: string): boolean {
  const [a, b] = [parts(latest), parts(own)]
  if (!a || !b) return false
  const at = a.findIndex((part, i) => part !== b[i])
  return at >= 0 && a[at] > b[at]
}

/** The newest Tack when it is newer than this one. GitHub's answer is only an address, and may be missing. */
export async function findNewVersion(env: Env): Promise<string | null> {
  const own = env.TACK_VERSION ?? ''
  if (!parts(own)) return null
  try {
    const answer = await fetch(`${RELEASES}/latest`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(WAIT_MS),
    })
    const address = answer.headers.get('Location') ?? ''
    const latest = address.startsWith(releasePage('')) ? address.slice(releasePage('').length) : ''
    return isNewer(latest, own) ? latest : null
  } catch {
    return null
  }
}
