import type { ExecutionContext, ScheduledController } from '@cloudflare/workers-types'
import { Hono } from 'hono'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { createDb } from './db/client'
import type { AppEnv, Bindings } from './env'
import { ApiError, errorBody } from './lib/errors'
import { purgeExpiredSessions } from './lib/session'
import { adminRoutes } from './routes/admin'
import { authRoutes } from './routes/auth'
import { meRoutes } from './routes/me'
import { playlistRoutes } from './routes/playlists'
import { publicRoutes } from './routes/public'
import { checkVideoStatuses } from './services/videos'

const app = new Hono<AppEnv>().basePath('/api')

app.use('*', async (c, next) => {
  c.set('db', createDb(c.env.DB))
  await next()
})

// 状態を変更するリクエストは Origin ヘッダーを検証する
app.use(
  '*',
  csrf({
    origin: (origin, c) => origin === (c.env as Bindings).APP_ORIGIN,
  }),
)

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json(errorBody(err.code, err.message, err.details), err.status)
  }
  if (err instanceof HTTPException) {
    return c.json(errorBody('http_error', err.message || 'エラーが発生しました'), err.status)
  }
  console.error(err)
  return c.json(errorBody('internal_error', 'サーバーでエラーが発生しました'), 500)
})

app.notFound((c) => c.json(errorBody('not_found', '見つかりません'), 404))

const routes = app
  .route('/', publicRoutes)
  .route('/auth', authRoutes)
  .route('/me', meRoutes)
  .route('/playlists', playlistRoutes)
  .route('/admin', adminRoutes)

export type AppType = typeof routes

/** 定期実行（Cron: 0 18 * * *、日本時間 03:00）。A-05 動画の公開状態チェック */
async function scheduled(_controller: ScheduledController, env: Bindings, _ctx: ExecutionContext) {
  const db = createDb(env.DB)
  const result = await checkVideoStatuses(db, env)
  console.log(`video status check: checked=${result.checked} changed=${result.changed.length}`, result.changed)
  await purgeExpiredSessions(db)
}

export default {
  fetch: app.fetch,
  scheduled,
}
