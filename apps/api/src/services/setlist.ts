import { eq } from 'drizzle-orm'
import type { SetlistInput } from '@nico/shared'
import { inJson, type Db } from '../db/client'
import { nowIso, performances, singers, songs, videos } from '../db/schema'
import type { Bindings } from '../env'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { mainSinger } from './videos'
import { resolveSongs, songKey } from './songs'

/** 同じ動画内で区間が重なっている行の組（警告用。保存は許容する） */
export function findOverlaps(rows: Array<{ startSec: number; endSec: number }>): Array<[number, number]> {
  const order = rows.map((r, i) => ({ ...r, i })).sort((a, b) => a.startSec - b.startSec)
  const overlaps: Array<[number, number]> = []
  for (let k = 1; k < order.length; k++) {
    const prev = order[k - 1]!
    const cur = order[k]!
    if (cur.startSec < prev.endSec) overlaps.push([prev.i, cur.i])
  }
  return overlaps
}

/**
 * A-03 セトリの全件置き換え。
 * 既存の歌唱は ID を保ったまま更新し（プレイリストからの参照を残すため）、
 * なくなった行は削除、新しい行は追加する。D1 の batch で1つのトランザクションにまとめる。
 */
export async function saveSetlist(db: Db, env: Bindings, videoId: string, input: SetlistInput) {
  const video = await db.select().from(videos).where(eq(videos.id, videoId)).get()
  if (!video) throw notFound('動画が見つかりません')
  const main = await mainSinger(db)
  if (!main) throw new ApiError(500, 'main_singer_missing', 'メイン歌唱者が登録されていません')

  const rows = input.performances

  // ---- 入力チェック ----
  const starts = new Set<number>()
  rows.forEach((r, i) => {
    const label = `${i + 1} 行目`
    if (video.durationSec > 0 && r.endSec > video.durationSec) {
      throw badRequest(`${label}: 終了秒が動画の長さ（${video.durationSec} 秒）を超えています`)
    }
    if (!r.singerIds.includes(main.id)) {
      throw new ApiError(400, 'main_singer_required', `${label}: 歌唱者に${main.name}を含めてください`)
    }
    if (starts.has(r.startSec)) throw badRequest(`${label}: 同じ開始秒の行がほかにあります`)
    starts.add(r.startSec)
  })

  const ownIds = new Set(
    (await db.select({ id: performances.id }).from(performances).where(eq(performances.videoId, videoId))).map(
      (r) => r.id,
    ),
  )
  for (const r of rows) {
    if (r.id !== undefined && !ownIds.has(r.id)) throw badRequest(`歌唱 ID ${r.id} はこの動画のものではありません`)
  }

  const singerIds = [...new Set(rows.flatMap((r) => r.singerIds))]
  if (singerIds.length > 0) {
    const found = await db.select({ id: singers.id }).from(singers).where(inJson(singers.id, singerIds))
    if (found.length !== singerIds.length) throw badRequest('存在しない歌唱者が含まれています')
  }
  const songIds = [...new Set(rows.flatMap((r) => (r.songId === undefined ? [] : [r.songId])))]
  if (songIds.length > 0) {
    const found = await db.select({ id: songs.id }).from(songs).where(inJson(songs.id, songIds))
    if (found.length !== songIds.length) throw badRequest('存在しない楽曲が含まれています')
  }

  // ---- 新しい楽曲を登録 ----
  const resolved = await resolveSongs(
    env.DB,
    rows.flatMap((r) => (r.song ? [r.song] : [])),
  )

  const now = nowIso()
  const payload = JSON.stringify(
    rows.map((r) => ({
      id: r.id ?? null,
      songId: r.songId ?? resolved.get(songKey(r.song!.title, r.song!.artist)),
      startSec: r.startSec,
      endSec: r.endSec,
      note: r.note ?? null,
      isCollab: new Set(r.singerIds).size > 1 ? 1 : 0,
      singerIds: [...new Set(r.singerIds)],
    })),
  )

  const d1 = env.DB
  await d1.batch([
    // なくなった行を削除
    d1
      .prepare(
        `DELETE FROM performances WHERE video_id = ?1 AND id NOT IN (
           SELECT json_extract(value, '$.id') FROM json_each(?2) WHERE json_extract(value, '$.id') IS NOT NULL)`,
      )
      .bind(videoId, payload),
    // UNIQUE(video_id, start_sec) の一時的な衝突を避けるため、残す行の開始秒をいったん負の値にする
    d1.prepare(`UPDATE performances SET start_sec = -id WHERE video_id = ?1`).bind(videoId),
    d1
      .prepare(
        `UPDATE performances SET
           song_id = json_extract(j.value, '$.songId'),
           start_sec = json_extract(j.value, '$.startSec'),
           end_sec = json_extract(j.value, '$.endSec'),
           note = json_extract(j.value, '$.note'),
           is_collab = json_extract(j.value, '$.isCollab'),
           updated_at = ?2
         FROM json_each(?1) j
         WHERE performances.id = json_extract(j.value, '$.id')`,
      )
      .bind(payload, now),
    d1
      .prepare(
        `INSERT INTO performances (video_id, song_id, start_sec, end_sec, note, is_collab, created_at, updated_at)
         SELECT ?1, json_extract(value, '$.songId'), json_extract(value, '$.startSec'), json_extract(value, '$.endSec'),
                json_extract(value, '$.note'), json_extract(value, '$.isCollab'), ?3, ?3
         FROM json_each(?2) WHERE json_extract(value, '$.id') IS NULL`,
      )
      .bind(videoId, payload, now),
    d1
      .prepare(
        `DELETE FROM performance_singers WHERE performance_id IN (SELECT id FROM performances WHERE video_id = ?1)`,
      )
      .bind(videoId),
    d1
      .prepare(
        `INSERT INTO performance_singers (performance_id, singer_id)
         SELECT p.id, s.value
         FROM json_each(?2) r
         INNER JOIN performances p ON p.video_id = ?1 AND p.start_sec = json_extract(r.value, '$.startSec')
         INNER JOIN json_each(json_extract(r.value, '$.singerIds')) s`,
      )
      .bind(videoId, payload),
    d1.prepare(`UPDATE videos SET updated_at = ?2 WHERE id = ?1`).bind(videoId, now),
  ])

  return { overlaps: findOverlaps(rows) }
}
