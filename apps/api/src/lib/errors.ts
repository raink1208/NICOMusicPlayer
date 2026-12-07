import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** API のエラー。`{ error: { code, message } }` の形式で返す。 */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
  }
}

export const notFound = (message = '見つかりません') => new ApiError(404, 'not_found', message)
export const badRequest = (message: string, details?: unknown) =>
  new ApiError(400, 'bad_request', message, details)
export const unauthorized = (message = 'ログインが必要です') => new ApiError(401, 'unauthorized', message)
export const forbidden = (message = '権限がありません') => new ApiError(403, 'forbidden', message)
export const conflict = (message: string) => new ApiError(409, 'conflict', message)

export function errorBody(code: string, message: string, details?: unknown) {
  return { error: details === undefined ? { code, message } : { code, message, details } }
}

/** D1 の UNIQUE 制約違反かどうか */
export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(causeMessage(err))
}

/** D1 の外部キー制約違反かどうか */
export function isForeignKeyViolation(err: unknown): boolean {
  return err instanceof Error && /FOREIGN KEY constraint failed/i.test(causeMessage(err))
}

function causeMessage(err: Error): string {
  let msg = err.message
  let cause: unknown = err.cause
  while (cause instanceof Error) {
    msg += ` ${cause.message}`
    cause = cause.cause
  }
  return msg
}
