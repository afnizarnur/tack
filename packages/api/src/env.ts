export type Env = {
  DB: D1Database
  WRITE_LIMITER: RateLimit
  IP_LIMITER: RateLimit
}
