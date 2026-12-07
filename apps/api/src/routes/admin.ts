import { and, asc, desc, eq, or, sql, type SQL } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  setlistSchema,
  singerInputSchema,
  singerUpdateSchema,
  songInputSchema,
  songListQuerySchema,
  songMergeSchema,
  songRefSchema,
  songUpdateSchema,
  splitSearchQuery,
  tagInputSchema,
  VIDEO_KINDS,
  VIDEO_STATUSES,
  videoCreateSchema,
  videoLookupSchema,
  videoUpdateSchema,
} from '@nico/shared'
import { escapeLike } from '../db/client'
import { singers, songs, tags, videos } from '../db/schema'
import type { AppEnv } from '../env'
import { requireAdmin } from '../lib/access'
import { noStore } from '../lib/cache'
import { badRequest, conflict, isForeignKeyViolation, isUniqueViolation, notFound } from '../lib/errors'
import { validate } from '../lib/validator'
import { performancesOfVideo } from '../services/performances'
import { toSinger, toSong, toVideo } from '../services/serialize'
import { saveSetlist } from '../services/setlist'
import { songDerived, tagsBySong } from '../services/songs'
import { checkVideoStatuses, createVideo, lookupVideo, refreshVideo } from '../services/videos'

const idParam = z.object({ id: z.coerce.number().int().positive() })

const videoListQuery = z.object({
  q: z.string().max(200).optional(),
  kind: z.enum(VIDEO_KINDS).optional(),
  status: z.enum(VIDEO_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
})

const PAGE = 100

/** UNIQUE 制約違反を 409 に変換する */
async function uniqueGuard<T>(fn: () => Promise<T>, message: string): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict(message)
    throw err
  }
}

// ---- A-01 歌唱者 ----

const singerRoutes = new Hono<AppEnv>()
  .get('/', async (c) => {
    const rows = await c.var.db
      .select()
      .from(singers)
      .orderBy(desc(singers.isMain), asc(singers.sortOrder), asc(singers.id))
    return c.json(rows.map(toSinger))
  })
  .post('/', validate('json', singerInputSchema), async (c) => {
    const body = c.req.valid('json')
    const [row] = await uniqueGuard(
      () => c.var.db.insert(singers).values({ ...body, isMain: false }).returning(),
      'スラッグまたはチャンネル ID がほかの歌唱者と重複しています',
    )
    return c.json(toSinger(row!), 201)
  })
  .patch('/:id', validate('param', idParam), validate('json', singerUpdateSchema), async (c) => {
    const { id } = c.req.valid('param')
    const body = c.req.valid('json')
    const [row] = await uniqueGuard(
      () => c.var.db.update(singers).set(body).where(eq(singers.id, id)).returning(),
      'スラッグまたはチャンネル ID がほかの歌唱者と重複しています',
    )
    if (!row) throw notFound('歌唱者が見つかりません')
    // チャンネル ID が変わったら、動画の「本人チャンネル」「チャンネルの持ち主」を付け直す
    if (body.youtubeChannelId !== undefined) {
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE videos SET owner_singer_id = ?1 WHERE channel_id = ?2 AND owner_singer_id IS NULL`,
        ).bind(row.id, row.youtubeChannelId ?? ''),
        c.env.DB.prepare(
          `UPDATE videos SET is_own_channel = (channel_id = (SELECT youtube_channel_id FROM singers WHERE is_main = 1))`,
        ),
      ])
    }
    return c.json(toSinger(row))
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    const { id } = c.req.valid('param')
    const row = await c.var.db.select().from(singers).where(eq(singers.id, id)).get()
    if (!row) throw notFound('歌唱者が見つかりません')
    if (row.isMain) throw badRequest('メイン歌唱者は削除できません')
    try {
      await c.var.db.delete(singers).where(eq(singers.id, id))
    } catch (err) {
      if (isForeignKeyViolation(err)) throw conflict('この歌唱者が参加している歌唱があるため削除できません')
      throw err
    }
    return c.json({ ok: true as const })
  })

// ---- A-02 動画 / A-03 セトリ / A-05 公開状態 ----

const videoRoutes = new Hono<AppEnv>()
  /** URL から YouTube の情報を取得（保存はしない） */
  .post('/lookup', validate('json', videoLookupSchema), async (c) => {
    return c.json(await lookupVideo(c.var.db, c.env, c.req.valid('json').input))
  })
  .get('/', validate('query', videoListQuery), async (c) => {
    const q = c.req.valid('query')
    const conds: SQL[] = []
    for (const token of splitSearchQuery(q.q ?? '')) {
      conds.push(sql`${videos.searchText} LIKE ${`%${escapeLike(token)}%`} ESCAPE '\\'`)
    }
    if (q.kind) conds.push(eq(videos.kind, q.kind))
    if (q.status) conds.push(eq(videos.status, q.status))
    const where = conds.length ? and(...conds) : undefined
    const db = c.var.db
    const [rows, total] = await Promise.all([
      db
        .select({
          video: videos,
          performanceCount: sql<number>`(SELECT count(*) FROM performances p WHERE p.video_id = "videos"."id")`,
        })
        .from(videos)
        .where(where)
        .orderBy(desc(videos.publishedAt))
        .limit(PAGE)
        .offset((q.page - 1) * PAGE),
      db.select({ n: sql<number>`count(*)` }).from(videos).where(where).get(),
    ])
    return c.json({
      items: rows.map((r) => ({ ...toVideo(r.video), performanceCount: r.performanceCount })),
      total: total?.n ?? 0,
      page: q.page,
      pageSize: PAGE,
    })
  })
  /** 再生不可の動画一覧 */
  .get('/unavailable', async (c) => {
    const rows = await c.var.db
      .select()
      .from(videos)
      .where(or(eq(videos.status, 'unavailable'), eq(videos.status, 'embed_disabled')))
      .orderBy(desc(videos.publishedAt))
    return c.json(rows.map(toVideo))
  })
  /** 公開状態のチェックを今すぐ実行する（定期実行と同じ処理） */
  .post('/check', async (c) => {
    return c.json(await checkVideoStatuses(c.var.db, c.env))
  })
  .get('/:videoId', async (c) => {
    const db = c.var.db
    const video = await db.select().from(videos).where(eq(videos.id, c.req.param('videoId'))).get()
    if (!video) throw notFound('動画が見つかりません')
    return c.json({ ...toVideo(video), performances: await performancesOfVideo(db, video.id) })
  })
  .post('/', validate('json', videoCreateSchema.extend({ song: songRefSchema.optional() })), async (c) => {
    const video = await createVideo(c.var.db, c.env, c.req.valid('json'))
    return c.json(toVideo(video), 201)
  })
  .patch('/:videoId', validate('json', videoUpdateSchema), async (c) => {
    const db = c.var.db
    const videoId = c.req.param('videoId')
    const exists = await db.select({ id: videos.id }).from(videos).where(eq(videos.id, videoId)).get()
    if (!exists) throw notFound('動画が見つかりません')
    const { refresh, ...fields } = c.req.valid('json')
    if (Object.keys(fields).length > 0) await db.update(videos).set(fields).where(eq(videos.id, videoId))
    if (refresh) await refreshVideo(c.env, videoId)
    const row = await db.select().from(videos).where(eq(videos.id, videoId)).get()
    return c.json(toVideo(row!))
  })
  .delete('/:videoId', async (c) => {
    await c.var.db.delete(videos).where(eq(videos.id, c.req.param('videoId')))
    return c.json({ ok: true as const })
  })
  /** セトリの全件置き換え（トランザクション） */
  .put('/:videoId/performances', validate('json', setlistSchema), async (c) => {
    const db = c.var.db
    const videoId = c.req.param('videoId')
    const { overlaps } = await saveSetlist(db, c.env, videoId, c.req.valid('json'))
    return c.json({ performances: await performancesOfVideo(db, videoId), overlaps })
  })

// ---- A-04 楽曲・タグ ----

async function setSongTags(c: { env: AppEnv['Bindings'] }, songId: number, tagIds: number[]) {
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM song_tags WHERE song_id = ?1').bind(songId),
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO song_tags (song_id, tag_id)
       SELECT ?1, value FROM json_each(?2) WHERE value IN (SELECT id FROM tags)`,
    ).bind(songId, JSON.stringify(tagIds)),
  ])
}

const songRoutes = new Hono<AppEnv>()
  .get('/', validate('query', songListQuerySchema), async (c) => {
    const db = c.var.db
    const q = c.req.valid('query')
    const conds = splitSearchQuery(q.q ?? '').map(
      (t) => sql`${songs.searchText} LIKE ${`%${escapeLike(t)}%`} ESCAPE '\\'`,
    )
    const rows = await db
      .select({
        song: songs,
        performanceCount: sql<number>`(SELECT count(*) FROM performances p WHERE p.song_id = "songs"."id")`,
      })
      .from(songs)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(asc(songs.sortKey), asc(songs.id))
      .limit(q.limit)
    const tagMap = await tagsBySong(
      db,
      rows.map((r) => r.song.id),
    )
    return c.json(
      rows.map((r) => ({ ...toSong(r.song, tagMap.get(r.song.id) ?? []), performanceCount: r.performanceCount })),
    )
  })
  .post('/', validate('json', songInputSchema), async (c) => {
    const { tagIds, ...body } = c.req.valid('json')
    const [row] = await uniqueGuard(
      () =>
        c.var.db
          .insert(songs)
          .values({ ...body, ...songDerived(body) })
          .returning(),
      '同じ曲名・アーティストの楽曲がすでにあります',
    )
    if (tagIds) await setSongTags(c, row!.id, tagIds)
    const tagMap = await tagsBySong(c.var.db, [row!.id])
    return c.json(toSong(row!, tagMap.get(row!.id) ?? []), 201)
  })
  .patch('/:id', validate('param', idParam), validate('json', songUpdateSchema), async (c) => {
    const db = c.var.db
    const { id } = c.req.valid('param')
    const current = await db.select().from(songs).where(eq(songs.id, id)).get()
    if (!current) throw notFound('楽曲が見つかりません')
    const { tagIds, ...body } = c.req.valid('json')
    const merged = { ...current, ...body }
    const [row] = await uniqueGuard(
      () =>
        db
          .update(songs)
          .set({ ...body, ...songDerived(merged) })
          .where(eq(songs.id, id))
          .returning(),
      '同じ曲名・アーティストの楽曲がすでにあります。統合を使ってください',
    )
    if (tagIds) await setSongTags(c, id, tagIds)
    const tagMap = await tagsBySong(db, [id])
    return c.json(toSong(row!, tagMap.get(id) ?? []))
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    try {
      await c.var.db.delete(songs).where(eq(songs.id, c.req.valid('param').id))
    } catch (err) {
      if (isForeignKeyViolation(err)) throw conflict('この楽曲の歌唱があるため削除できません。統合を使ってください')
      throw err
    }
    return c.json({ ok: true as const })
  })
  /** 楽曲の統合（表記ゆれで重複した楽曲を1つにまとめ、歌唱の参照を付け替える） */
  .post('/:id/merge', validate('param', idParam), validate('json', songMergeSchema), async (c) => {
    const { id } = c.req.valid('param')
    const { intoId } = c.req.valid('json')
    if (id === intoId) throw badRequest('同じ楽曲には統合できません')
    const db = c.var.db
    const [from, into] = await Promise.all([
      db.select().from(songs).where(eq(songs.id, id)).get(),
      db.select().from(songs).where(eq(songs.id, intoId)).get(),
    ])
    if (!from || !into) throw notFound('楽曲が見つかりません')
    const now = new Date().toISOString()
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE performances SET song_id = ?2, updated_at = ?3 WHERE song_id = ?1').bind(id, intoId, now),
      c.env.DB.prepare(
        'INSERT OR IGNORE INTO song_tags (song_id, tag_id) SELECT ?2, tag_id FROM song_tags WHERE song_id = ?1',
      ).bind(id, intoId),
      c.env.DB.prepare('DELETE FROM songs WHERE id = ?1').bind(id),
    ])
    const tagMap = await tagsBySong(db, [intoId])
    return c.json(toSong(into, tagMap.get(intoId) ?? []))
  })

const tagRoutes = new Hono<AppEnv>()
  .get('/', async (c) => {
    const rows = await c.var.db
      .select({
        id: tags.id,
        name: tags.name,
        songCount: sql<number>`(SELECT count(*) FROM song_tags st WHERE st.tag_id = "tags"."id")`,
      })
      .from(tags)
      .orderBy(asc(tags.name))
    return c.json(rows)
  })
  .post('/', validate('json', tagInputSchema), async (c) => {
    const [row] = await uniqueGuard(
      () => c.var.db.insert(tags).values(c.req.valid('json')).returning(),
      '同じ名前のタグがすでにあります',
    )
    return c.json(row!, 201)
  })
  .patch('/:id', validate('param', idParam), validate('json', tagInputSchema), async (c) => {
    const [row] = await uniqueGuard(
      () =>
        c.var.db.update(tags).set(c.req.valid('json')).where(eq(tags.id, c.req.valid('param').id)).returning(),
      '同じ名前のタグがすでにあります',
    )
    if (!row) throw notFound('タグが見つかりません')
    return c.json(row)
  })
  .delete('/:id', validate('param', idParam), async (c) => {
    await c.var.db.delete(tags).where(eq(tags.id, c.req.valid('param').id))
    return c.json({ ok: true as const })
  })

export const adminRoutes = new Hono<AppEnv>()
  .use('*', noStore, requireAdmin)
  .get('/', (c) => c.json({ ok: true as const, email: c.var.adminEmail }))
  .route('/singers', singerRoutes)
  .route('/videos', videoRoutes)
  .route('/songs', songRoutes)
  .route('/tags', tagRoutes)
