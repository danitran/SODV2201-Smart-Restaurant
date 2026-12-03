export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.fields = fields
  }
}

export const badRequest = (message, fields) => new HttpError(400, message, fields)
export const invalidFields = (fields) => new HttpError(400, 'Please fix the highlighted fields.', fields)
export const unauthorized = (message = 'Please sign in to continue.') => new HttpError(401, message)
export const forbidden = (message = 'You do not have permission to do that.') => new HttpError(403, message)
export const notFound = (message = 'Not found.') => new HttpError(404, message)
export const conflict = (message, fields) => new HttpError(409, message, fields)
