import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  performanceSearchQuerySchema,
  randomQuerySchema,
  videoListQuerySchema,
  type Singer,
  type SiteStats,
  type VideoSummary,
} from '@nico/shared'
import { performanceSingers, performances, singers, songs, tags, videos } from '../db/schema'
import type { AppEnv } from '../env'
import { publicCache } from '../lib/cache'
import { notFound } from '../lib/errors'
import { validate } from '../lib/validator'
import {
  performancesOfSong,
  performancesOfVideo,
  randomPerformances,
  searchPerformances,
} from '../services/performances'
import { toSinger, toSong, toVideo, toVideoSummary } from '../services/serialize'
import { tagsBySong } from '../services/songs'

const idParam = z.object({ id: z.coerce.number().int().positive() })

export const publicRoutes = new Hono<AppEnv>()
  /** 歌唱者一覧（メイン歌唱者が先頭） */
  .get('/singers', publicCache(), async (c) => {
    const rows = await c.var.db
      .select()
      .from(singers)
      .orderBy(desc(singers.isMain), asc(singers.sortOrder), asc(singers.id))
    return c.json(rows.map(toSinger) satisfies Singer[])
  })

  /** 歌唱者の詳細 */
  .get('/singers/:slug', publicCache(), async (c) => {
    const db = c.var.db
    const singer = await db.select().from(singers).where(eq(singers.slug, c.req.param('slug'))).get()
    if (!singer) throw notFound('歌唱者が見つかりません')
    const stats = await db
      .select({
        performanceCount: sql<number>`count(*)`,
        videoCount: sql<number>`count(DISTINCT ${performances.videoId})`,
      })
      .from(performanceSingers)
      .innerJoin(performances, eq(performances.id, performanceSingers.performanceId))
      .where(eq(performanceSingers.singerId, singer.id))
      .get()
    return c.json({
      ...toSinger(singer),
      performanceCount: stats?.performanceCount ?? 0,
      videoCount: stats?.videoCount ?? 0,
    })
  })

  /** サイト全体の集計（歌枠の本数・歌唱のある楽曲の数） */
  .get('/stats', publicCache(), async (c) => {
    const db = c.var.db
    const [utawaku, sung] = await Promise.all([
      db.select({ n: sql<number>`count(*)` }).from(videos).where(eq(videos.kind, 'utawaku')).get(),
      db.select({ n: sql<number>`count(DISTINCT ${performances.songId})` }).from(performances).get(),
    ])
    return c.json({ utawakuCount: utawaku?.n ?? 0, songCount: sung?.n ?? 0 } satisfies SiteStats)
  })

  /** 歌唱の検索 */
  .get('/performances', publicCache(), validate('query', performanceSearchQuerySchema), async (c) => {
    return c.json(await searchPerformances(c.var.db, c.req.valid('query')))
  })

  /** 再生できる歌唱をランダムに N 件 */
  .get('/performances/random', validate('query', randomQuerySchema), async (c) => {
    const query = c.req.valid('query')
    c.header('Cache-Control', 'no-store')
    return c.json({ items: await randomPerformances(c.var.db, query, query.count) })
  })

  /** 楽曲と、その楽曲の歌唱一覧 */
  .get('/songs/:id', publicCache(), validate('param', idParam), async (c) => {
    const db = c.var.db
    const { id } = c.req.valid('param')
    const song = await db.select().from(songs).where(eq(songs.id, id)).get()
    if (!song) throw notFound('楽曲が見つかりません')
    const tagMap = await tagsBySong(db, [id])
    return c.json({ ...toSong(song, tagMap.get(id) ?? []), performances: await performancesOfSong(db, id) })
  })

  /** 動画の一覧（新しい順） */
  .get('/videos', publicCache(), validate('query', videoListQuerySchema), async (c) => {
    const db = c.var.db
    const q = c.req.valid('query')
    const conds: SQL[] = []
    if (q.kind) conds.push(eq(videos.kind, q.kind))
    if (q.singer) {
      conds.push(sql`${videos.id} IN (
        SELECT ${performances.videoId} FROM ${performances}
        INNER JOIN ${performanceSingers} ON ${performanceSingers.performanceId} = ${performances.id}
        INNER JOIN ${singers} ON ${singers.id} = ${performanceSingers.singerId}
        WHERE ${singers.slug} = ${q.singer})`)
    }
    const rows = await db
      .select()
      .from(videos)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(videos.publishedAt), asc(videos.id))
      .limit(q.limit)
    return c.json(rows.map(toVideoSummary) satisfies VideoSummary[])
  })

  /** 動画とセトリ */
  .get('/videos/:videoId', publicCache(), async (c) => {
    const db = c.var.db
    const video = await db.select().from(videos).where(eq(videos.id, c.req.param('videoId'))).get()
    if (!video) throw notFound('動画が見つかりません')
    const owner = video.ownerSingerId
      ? await db.select().from(singers).where(eq(singers.id, video.ownerSingerId)).get()
      : undefined
    return c.json({
      ...toVideo(video),
      owner: owner ? toSinger(owner) : null,
      performances: await performancesOfVideo(db, video.id),
    })
  })

  /** タグ一覧 */
  .get('/tags', publicCache(), async (c) => {
    return c.json(await c.var.db.select().from(tags).orderBy(asc(tags.name)))
  })

  /** sitemap.xml の生成用 */
  .get('/sitemap', publicCache(3600), async (c) => {
    const db = c.var.db
    const [singerRows, songRows, videoRows] = await Promise.all([
      db.select({ slug: singers.slug, updatedAt: singers.updatedAt }).from(singers),
      db.select({ id: songs.id, updatedAt: songs.updatedAt }).from(songs),
      db.select({ id: videos.id, updatedAt: videos.updatedAt }).from(videos),
    ])
    return c.json({ singers: singerRows, songs: songRows, videos: videoRows })
  })
