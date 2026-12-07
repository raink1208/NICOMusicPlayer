import type { ClientResponse } from 'hono/client'
import { hc } from 'hono/client'
import type { SuccessStatusCode } from 'hono/utils/http-status'
import type { AppType } from '@nico/api'

export type ApiClient = ReturnType<typeof hc<AppType>>

export function createApiClient(baseUrl: string, fetchImpl?: typeof fetch): ApiClient {
  return hc<AppType>(baseUrl, fetchImpl ? { fetch: fetchImpl } : undefined)
}

/** API が返したエラー（`{ error: { code, message } }`） */
export class ApiFetchError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

type OkBody<R> = R extends ClientResponse<infer T, infer S, infer _F> ? (S extends SuccessStatusCode ? T : never) : never

/** レスポンスが成功なら本文を返し、失敗なら ApiFetchError を投げる */
export async function unwrap<R extends ClientResponse<unknown, number, string>>(promise: Promise<R> | R): Promise<OkBody<R>> {
  const res = await promise
  if (!res.ok) {
    let code = 'http_error'
    let message = `通信に失敗しました（${res.status}）`
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } }
      if (body?.error?.code) code = body.error.code
      if (body?.error?.message) message = body.error.message
    } catch {
      // JSON でない
    }
    throw new ApiFetchError(res.status, code, message)
  }
  return (await res.json()) as OkBody<R>
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiFetchError) return err.message
  if (err instanceof Error) return err.message
  return 'エラーが発生しました'
}
