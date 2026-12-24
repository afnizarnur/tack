import { DrizzleQueryError } from 'drizzle-orm'

export type ServiceErrorCode =
  | 'not_found'
  | 'not_yours'
  | 'invalid_input'
  | 'keep_cannot_resolve'
  | 'already_resolved'
  | 'not_resolved'
  | 'changes_already_saved'
  | 'moved'
  | 'project_limit'
  | 'not_accepted'

export class ServiceError extends Error {
  constructor(
    readonly code: ServiceErrorCode,
    readonly status: 400 | 403 | 404 | 409,
  ) {
    super(code)
  }
}

export const notFound = () => new ServiceError('not_found', 404)
export const notYours = () => new ServiceError('not_yours', 403)
export const invalidInput = () => new ServiceError('invalid_input', 400)
export const keepCannotResolve = () => new ServiceError('keep_cannot_resolve', 409)
export const alreadyResolved = () => new ServiceError('already_resolved', 409)
export const notResolved = () => new ServiceError('not_resolved', 409)
export const moved = () => new ServiceError('moved', 409)
export const notAccepted = () => new ServiceError('not_accepted', 409)
export const projectLimit = () => new ServiceError('project_limit', 409)
export const changesAlreadySaved = () => new ServiceError('changes_already_saved', 409)

// The message of a failed query lists its values, such as emails. Its cause does not.
export const loggable = (error: unknown): unknown =>
  error instanceof DrizzleQueryError ? error.cause : error
