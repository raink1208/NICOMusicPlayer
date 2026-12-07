import { count, eq } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import {
  MAX_PLAYLISTS_PER_USER,
  playlistCreateSchema,
  playlistItemsSchema,
  playlistUpdateSchema,
  type PlaylistDetail,
} from '@nico/shared'
import { playlists, users } from '../db/schema'
import type { AppEnv } from '../env'
import { noStore } from '../lib/cache'
import { newPublicId } from '../lib/crypto'
import { badRequest, notFound, unauthorized } from '../lib/errors'
import { loadUser, requireUser } from '../lib/session'
import { validate } from '../lib/validator'
import { performancesByIds } from '../services/performances'
import { appendItems, playlistItemIds, playlistSummary, replaceItems } from '../services/playlists'

/** 本人のプレイリストを取得する（他人のものは 404 にして存在を明かさない） */
async function ownPlaylist(c: Context<AppEnv>, publicId: string) {
  const user = c.var.user
  if (!user) throw unauthorized()
  const row = await c.var.db.select().from(playlists).where(eq(playlists.publicId, publicId)).get()
  if (!row || row.userId !== user.id) throw notFound('プレイリストが見つかりません')
  return row
}

export const playlistRoutes = new Hono<AppEnv>()
  .use('*', noStore, loadUser)

  /** 作成（performanceIds を指定すればキューから保存できる） */
  .post('/', requireUser, validate('json', playlistCreateSchema), async (c) => {
    const db = c.var.db
    const user = c.var.user!
    const body = c.req.valid('json')
    const existing = await db.select({ n: count() }).from(playlists).where(eq(playlists.userId, user.id)).get()
    if ((existing?.n ?? 0) >= MAX_PLAYLISTS_PER_USER) {
      throw badRequest(`プレイリストは ${MAX_PLAYLISTS_PER_USER} 個まで作成できます`)
    }
    const [row] = await db
      .insert(playlists)
      .values({
        publicId: newPublicId(),
        userId: user.id,
        title: body.title,
        description: body.description,
        visibility: body.visibility,
      })
      .returning()
    if (!row) throw new Error('failed to create playlist')
    if (body.performanceIds.length > 0) await replaceItems(db, c.env, row.id, body.performanceIds)
    return c.json(await playlistSummary(db, row.id), 201)
  })

  /** 詳細（本人、または限定公開なら誰でも） */
  .get('/:publicId', async (c) => {
    const db = c.var.db
    const row = await db
      .select({ playlist: playlists, ownerName: users.displayName })
      .from(playlists)
      .innerJoin(users, eq(users.id, playlists.userId))
      .where(eq(playlists.publicId, c.req.param('publicId')))
      .get()
    const isOwner = Boolean(row && c.var.user && row.playlist.userId === c.var.user.id)
    if (!row || (!isOwner && row.playlist.visibility !== 'unlisted')) throw notFound('プレイリストが見つかりません')

    const items = await performancesByIds(db, await playlistItemIds(db, row.playlist.id))
    const summary = await playlistSummary(db, row.playlist.id)
    return c.json({ ...summary, isOwner, ownerName: row.ownerName, items } satisfies PlaylistDetail)
  })

  /** 名前・説明・公開範囲の変更 */
  .patch('/:publicId', requireUser, validate('json', playlistUpdateSchema), async (c) => {
    const row = await ownPlaylist(c, c.req.param('publicId'))
    const body = c.req.valid('json')
    if (Object.keys(body).length > 0) {
      await c.var.db.update(playlists).set(body).where(eq(playlists.id, row.id))
    }
    return c.json(await playlistSummary(c.var.db, row.id))
  })

  .delete('/:publicId', requireUser, async (c) => {
    const row = await ownPlaylist(c, c.req.param('publicId'))
    await c.var.db.delete(playlists).where(eq(playlists.id, row.id))
    return c.json({ ok: true as const })
  })

  /** 末尾に追加 */
  .post('/:publicId/items', requireUser, validate('json', playlistItemsSchema), async (c) => {
    const row = await ownPlaylist(c, c.req.param('publicId'))
    const itemCount = await appendItems(c.var.db, c.env, row.id, c.req.valid('json').performanceIds)
    return c.json({ itemCount })
  })

  /** 全件置き換え（並べ替え・削除） */
  .put('/:publicId/items', requireUser, validate('json', playlistItemsSchema), async (c) => {
    const row = await ownPlaylist(c, c.req.param('publicId'))
    const itemCount = await replaceItems(c.var.db, c.env, row.id, c.req.valid('json').performanceIds)
    return c.json({ itemCount })
  })
