export type Env = {
  DB: D1Database
  WRITE_LIMITER: RateLimit
  IP_LIMITER: RateLimit
  SPACE_LIMITER: RateLimit
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  GOOGLE_TEST_BASE?: string
  OWNER_EMAIL?: string
  HOST_NAME?: string
  CONTACT_EMAIL?: string
  /** "guests" or "google", see lib/reviewers.ts */
  REVIEWERS?: string
  /** Such as v0.6.0. The deploy sets it, see scripts/version.ts */
  TACK_VERSION?: string
  /** How many stars Tack had on GitHub at the deploy. */
  TACK_STARS?: string
}
