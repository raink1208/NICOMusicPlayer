import type { MiddlewareHandler } from 'hono'
import { cache } from 'hono/cache'
import type { AppEnv } from '../env'

/**
 * 公開 GET 用のキャッシュ。`Cache-Control: public, s-maxage=…` を付け、
 * EDGE_CACHE=on のときは Cache API でエッジにキャッシュする。
 */
export function publicCache(maxAgeSec = 60): MiddlewareHandler<AppEnv> {
  const cacheControl = `public, s-maxage=${maxAgeSec}`
  const edge = cache({ cacheName: 'nmp-api', cacheControl, wait: false })
  return async (c, next) => {
    if (c.req.method !== 'GET') return next()
    if (c.env.EDGE_CACHE === 'on' && typeof caches !== 'undefined') {
      return edge(c, next)
    }
    await next()
    if (c.res.ok) c.header('Cache-Control', cacheControl)
  }
}

/** ログイン状態などによって内容が変わるレスポンス */
export const noStore: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  c.header('Cache-Control', 'private, no-store')
}
