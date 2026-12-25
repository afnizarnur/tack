import type { Env } from '../env'

/** How reviewers comment. Anything unclear means Google, so an update never opens commenting. */
export const reviewerMode = (env: Env): 'guests' | 'google' =>
  env.REVIEWERS === 'guests' ? 'guests' : 'google'
