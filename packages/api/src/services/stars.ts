const REPO = 'https://api.github.com/repos/afnizarnur/tack'
const WAIT_MS = 1500
const FRESH_MS = 60 * 60_000
const RETRY_MS = 5 * 60_000
const KEEP_S = 30 * 24 * 60 * 60

type Kept = { stars: number | null; askAgainAt: number }

/** Also used by the deploy, which saves the answer as the number to start with. */
export async function askGitHub(): Promise<number | null> {
  try {
    const answer = await fetch(REPO, {
      // GitHub refuses requests without a name.
      headers: { 'User-Agent': 'tack', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(WAIT_MS),
    })
    if (!answer.ok) return null
    const { stargazers_count: stars } = (await answer.json()) as { stargazers_count?: unknown }
    return Number.isInteger(stars) && (stars as number) >= 0 ? (stars as number) : null
  } catch {
    return null
  }
}

/**
 * How many stars Tack has on GitHub, for the button on its site. Asks at most once an hour in each
 * place the site is served from. When GitHub does not say, the last known number stays, or the one from
 * the deploy: GitHub limits requests by address, and Workers share theirs with many others.
 */
export async function countStars(
  origin: string,
  atDeploy?: string,
  now = Date.now(),
): Promise<number | null> {
  const cache = await caches.open('stars')
  const key = `${origin}/stars/kept`
  const kept = (await (await cache.match(key))?.json()) as Kept | undefined
  const first = /^\d+$/.test(atDeploy ?? '') ? Number(atDeploy) : null
  if (kept && kept.askAgainAt > now) return kept.stars ?? first
  const asked = await askGitHub()
  const stars = asked ?? kept?.stars ?? null
  const next: Kept = { stars, askAgainAt: now + (asked === null ? RETRY_MS : FRESH_MS) }
  await cache.put(
    key,
    Response.json(next, { headers: { 'Cache-Control': `public, max-age=${KEEP_S}` } }),
  )
  return stars ?? first
}
