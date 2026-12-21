export class ServiceError extends Error {
  constructor(
    readonly code: 'not_found' | 'not_yours',
    readonly status: 403 | 404,
  ) {
    super(code)
  }
}

export const notFound = () => new ServiceError('not_found', 404)
export const notYours = () => new ServiceError('not_yours', 403)
