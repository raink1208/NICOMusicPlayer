import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import type { User } from '@nico/shared'
import { users } from '../db/schema'
import type { AppEnv } from '../env'
import { noStore } from '../lib/cache'
import { destroySession, loadUser, requireUser } from '../lib/session'
import { listPlaylistsOfUser } from '../services/playlists'

export const meRoutes = new Hono<AppEnv>()
  .use('*', noStore, loadUser)

  /** ログイン中のユーザー（未ログインなら null） */
  .get('/', (c) => {
    const u = c.var.user
    const body: User | null = u ? { id: u.id, displayName: u.displayName, avatarUrl: u.avatarUrl } : null
    return c.json(body)
  })

  /** アカウント削除（プレイリスト・セッションも CASCADE で削除される） */
  .delete('/', requireUser, async (c) => {
    await destroySession(c)
    await c.var.db.delete(users).where(eq(users.id, c.var.user!.id))
    return c.json({ ok: true as const })
  })

  /** 自分のプレイリスト一覧 */
  .get('/playlists', requireUser, async (c) => {
    return c.json(await listPlaylistsOfUser(c.var.db, c.var.user!.id))
  })
