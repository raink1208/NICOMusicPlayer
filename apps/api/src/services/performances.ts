import { and, asc, desc, eq, sql, type SQL, type SQLWrapper } from 'drizzle-orm'
import {
  splitSearchQuery,
  type Performance,
  type PerformanceFilter,
  type PerformancePage,
  type PerformanceSearchQuery,
  type SearchSort,
} from '@nico/shared'
import { escapeLike, inJson, type Db } from '../db/client'
import { performanceSingers, performances, singers, songs, videos } from '../db/schema'
import { base64url, base64urlDecode } from '../lib/crypto'
import { badRequest } from '../lib/errors'
import { toSingerSummary } from './serialize'

const fields = {
  id: performances.id,
  startSec: performances.startSec,
  endSec: performances.endSec,
  note: performances.note,
  video: {
    id: videos.id,
    kind: videos.kind,
    title: videos.title,
    channelTitle: videos.channelTitle,
    isOwnChannel: videos.isOwnChannel,
    thumbnailUrl: videos.thumbnailUrl,
    status: videos.status,
    publishedAt: videos.publishedAt,
  },
  song: { id: songs.id, title: songs.title, artist: songs.artist },
  sortKey: songs.sortKey,
}

type Row = {
  id: number
  startSec: number
  endSec: number
  note: string | null
  video: Performance['video']
  song: Performance['song']
  sortKey: string
}

function baseQuery(db: Db) {
  return db
    .select(fields)
    .from(performances)
    .innerJoin(videos, eq(videos.id, performances.videoId))
    .innerJoin(songs, eq(songs.id, performances.songId))
    .$dynamic()
}

/** 日本時間の日付（YYYY-MM-DD）の 0 時を UTC の ISO 文字列にする */
function jstDateStart(date: string, addDays = 0): string {
  const d = new Date(`${date}T00:00:00+09:00`)
  if (Number.isNaN(d.getTime())) throw badRequest(`日付が不正です: ${date}`)
  d.setUTCDate(d.getUTCDate() + addDays)
  return d.toISOString()
}

/** 絞り込み条件を SQL の条件に変換する */
export function filterConditions(filter: PerformanceFilter): SQL[] {
  const conds: SQL[] = []

  for (const token of splitSearchQuery(filter.q ?? '')) {
    const pattern = `%${escapeLike(token)}%`
    conds.push(
      sql`(${songs.searchText} LIKE ${pattern} ESCAPE '\\' OR ${videos.searchText} LIKE ${pattern} ESCAPE '\\')`,
    )
  }
  if (filter.singer.length > 0) {
    conds.push(sql`EXISTS (
      SELECT 1 FROM ${performanceSingers}
      INNER JOIN ${singers} ON ${singers.id} = ${performanceSingers.singerId}
      WHERE ${performanceSingers.performanceId} = ${performances.id}
        AND ${inJson(singers.slug, filter.singer)}
    )`)
  }
  if (filter.collab) conds.push(eq(performances.isCollab, filter.collab === 'collab'))
  if (filter.channel) conds.push(eq(videos.isOwnChannel, filter.channel === 'own'))
  if (filter.kind) conds.push(eq(videos.kind, filter.kind))
  if (filter.tag.length > 0) {
    conds.push(sql`${performances.songId} IN (SELECT song_id FROM song_tags WHERE ${inJson(sql`tag_id`, filter.tag)})`)
  }
  if (filter.from) conds.push(sql`${videos.publishedAt} >= ${jstDateStart(filter.from)}`)
  if (filter.to) conds.push(sql`${videos.publishedAt} < ${jstDateStart(filter.to, 1)}`)
  return conds
}

// ---- 並び順とカーソル ----

interface SortColumn {
  expr: SQLWrapper
  dir: 'asc' | 'desc'
  value: (row: Row) => string | number
}

const SORTS: Record<SearchSort, SortColumn[]> = {
  new: [
    { expr: videos.publishedAt, dir: 'desc', value: (r) => r.video.publishedAt },
    { expr: performances.startSec, dir: 'asc', value: (r) => r.startSec },
    { expr: performances.id, dir: 'asc', value: (r) => r.id },
  ],
  old: [
    { expr: videos.publishedAt, dir: 'asc', value: (r) => r.video.publishedAt },
    { expr: performances.startSec, dir: 'asc', value: (r) => r.startSec },
    { expr: performances.id, dir: 'asc', value: (r) => r.id },
  ],
  title: [
    { expr: songs.sortKey, dir: 'asc', value: (r) => r.sortKey },
    { expr: videos.publishedAt, dir: 'desc', value: (r) => r.video.publishedAt },
    { expr: performances.id, dir: 'asc', value: (r) => r.id },
  ],
}

function encodeCursor(values: Array<string | number>): string {
  return base64url(new TextEncoder().encode(JSON.stringify(values)))
}

function decodeCursor(cursor: string, columns: SortColumn[]): Array<string | number> {
  try {
    const values: unknown = JSON.parse(new TextDecoder().decode(base64urlDecode(cursor)))
    if (
      Array.isArray(values) &&
      values.length === columns.length &&
      values.every((v) => typeof v === 'string' || typeof v === 'number')
    ) {
      return values
    }
  } catch {
    // fallthrough
  }
  throw badRequest('cursor が不正です')
}

/** (c0, c1, …) が cursor の値より後ろにある行を選ぶ条件（列ごとに昇順・降順が混在してよい） */
function keysetCondition(columns: SortColumn[], values: Array<string | number>): SQL {
  const ors: SQL[] = columns.map((col, i) => {
    const parts: SQL[] = columns.slice(0, i).map((prev, j) => sql`${prev.expr} = ${values[j]}`)
    parts.push(col.dir === 'asc' ? sql`${col.expr} > ${values[i]}` : sql`${col.expr} < ${values[i]}`)
    return sql`(${sql.join(parts, sql` AND `)})`
  })
  return sql`(${sql.join(ors, sql` OR `)})`
}

// ---- 歌唱者の読み込みと整形 ----

async function hydrate(db: Db, rows: Row[]): Promise<Performance[]> {
  if (rows.length === 0) return []
  const ids = [...new Set(rows.map((r) => r.id))]
  const singerRows = await db
    .select({ performanceId: performanceSingers.performanceId, singer: singers })
    .from(performanceSingers)
    .innerJoin(singers, eq(singers.id, performanceSingers.singerId))
    .where(inJson(performanceSingers.performanceId, ids))
    .orderBy(desc(singers.isMain), asc(singers.sortOrder), asc(singers.id))

  const byPerformance = new Map<number, Performance['singers']>()
  for (const { performanceId, singer } of singerRows) {
    const list = byPerformance.get(performanceId) ?? []
    list.push(toSingerSummary(singer))
    byPerformance.set(performanceId, list)
  }
  return rows.map(({ sortKey: _sortKey, ...r }) => ({ ...r, singers: byPerformance.get(r.id) ?? [] }))
}

// ---- 公開する関数 ----

export async function searchPerformances(db: Db, query: PerformanceSearchQuery): Promise<PerformancePage> {
  const columns = SORTS[query.sort]
  const conds = filterConditions(query)
  if (query.cursor) conds.push(keysetCondition(columns, decodeCursor(query.cursor, columns)))

  const rows = await baseQuery(db)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(...columns.map((c) => (c.dir === 'asc' ? asc(c.expr as never) : desc(c.expr as never))))
    .limit(query.limit + 1)

  const hasMore = rows.length > query.limit
  const page = hasMore ? rows.slice(0, query.limit) : rows
  const last = page.at(-1)
  return {
    items: await hydrate(db, page),
    nextCursor: hasMore && last ? encodeCursor(columns.map((c) => c.value(last))) : null,
  }
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

const hasFilter = (f: PerformanceFilter) =>
  Boolean(f.q || f.singer.length || f.collab || f.channel || f.kind || f.tag.length || f.from || f.to)

/** 再生できる歌唱をランダムに count 件選ぶ */
export async function randomPerformances(db: Db, filter: PerformanceFilter, count: number): Promise<Performance[]> {
  const available = eq(videos.status, 'available')

  if (!hasFilter(filter)) {
    // 条件がなければ、ID をランダムに選んで引く（全件を走査する ORDER BY RANDOM() を避ける）
    const range = await db
      .select({ min: sql<number>`min(${performances.id})`, max: sql<number>`max(${performances.id})` })
      .from(performances)
      .get()
    if (!range || range.min === null) return []
    const ids = new Set<number>()
    const span = range.max - range.min + 1
    for (let i = 0; i < Math.min(span, count * 3); i++) {
      ids.add(range.min + Math.floor(Math.random() * span))
    }
    const rows = await baseQuery(db).where(and(available, inJson(performances.id, [...ids])))
    if (rows.length >= count || span <= count * 3) {
      return hydrate(db, shuffleInPlace(rows).slice(0, count))
    }
  }

  const rows = await baseQuery(db)
    .where(and(available, ...filterConditions(filter)))
    .orderBy(sql`random()`)
    .limit(count)
  return hydrate(db, rows)
}

/** ID の順序を保って歌唱を取得する（存在しない ID は除く） */
export async function performancesByIds(db: Db, ids: number[]): Promise<Performance[]> {
  if (ids.length === 0) return []
  const rows = await baseQuery(db).where(inJson(performances.id, [...new Set(ids)]))
  const hydrated = await hydrate(db, rows)
  const byId = new Map(hydrated.map((p) => [p.id, p]))
  return ids.map((id) => byId.get(id)).filter((p): p is Performance => p !== undefined)
}

/** 動画のセトリ（開始秒の順） */
export async function performancesOfVideo(db: Db, videoId: string): Promise<Performance[]> {
  const rows = await baseQuery(db).where(eq(performances.videoId, videoId)).orderBy(asc(performances.startSec))
  return hydrate(db, rows)
}

/** 楽曲の歌唱一覧（新しい順） */
export async function performancesOfSong(db: Db, songId: number): Promise<Performance[]> {
  const rows = await baseQuery(db)
    .where(eq(performances.songId, songId))
    .orderBy(desc(videos.publishedAt), asc(performances.startSec))
  return hydrate(db, rows)
}
