import { asc, eq, sql } from 'drizzle-orm'
import { buildSearchText, extractVideoId, type VideoKind, type YouTubeVideoInfo } from '@nico/shared'
import type { Db } from '../db/client'
import { nowIso, performanceSingers, performances, singers, videos, type VideoRow } from '../db/schema'
import type { Bindings } from '../env'
import { badRequest, conflict, notFound } from '../lib/errors'
import { YOUTUBE_BATCH_SIZE, fetchYouTubeVideos, guessSongTitle, statusOf } from '../lib/youtube'
import { resolveSongs, type SongFields } from './songs'

export function parseVideoInput(input: string): string {
  const id = extractVideoId(input)
  if (!id) throw badRequest('YouTube の URL または動画 ID を入力してください')
  return id
}

export async function mainSinger(db: Db) {
  return db.select().from(singers).where(eq(singers.isMain, true)).get()
}

/** チャンネル ID から、本人チャンネルかどうかと、チャンネルの持ち主（登録済みの歌唱者）を判定する */
export async function resolveChannel(db: Db, channelId: string) {
  const owner = await db.select().from(singers).where(eq(singers.youtubeChannelId, channelId)).get()
  return { isOwnChannel: owner?.isMain ?? false, ownerSingerId: owner?.id ?? null, owner: owner ?? null }
}

/** 登録前のプレビュー（保存はしない） */
export async function lookupVideo(db: Db, env: Bindings, input: string) {
  const id = parseVideoInput(input)
  const info = (await fetchYouTubeVideos(env.YOUTUBE_API_KEY, [id])).get(id)
  if (!info) throw notFound('動画が見つかりません（削除済み・非公開の可能性があります）')
  const channel = await resolveChannel(db, info.channelId)
  const existing = await db.select({ id: videos.id }).from(videos).where(eq(videos.id, id)).get()
  return {
    info,
    status: statusOf(info),
    isOwnChannel: channel.isOwnChannel,
    ownerSingerId: channel.ownerSingerId,
    alreadyRegistered: Boolean(existing),
    suggestedSongTitle: guessSongTitle(info.title),
  }
}

function videoValuesFromInfo(info: YouTubeVideoInfo) {
  return {
    title: info.title,
    searchText: buildSearchText(info.title),
    channelId: info.channelId,
    channelTitle: info.channelTitle,
    publishedAt: info.publishedAt,
    durationSec: info.durationSec,
    thumbnailUrl: info.thumbnailUrl,
    status: statusOf(info),
    lastCheckedAt: nowIso(),
  }
}

export interface CreateVideoInput {
  input: string
  kind: VideoKind
  ownerSingerId?: number | null
  /** 歌ってみたの場合の楽曲（省略時は動画タイトルから推測する） */
  song?: SongFields
}

export async function createVideo(db: Db, env: Bindings, input: CreateVideoInput): Promise<VideoRow> {
  const id = parseVideoInput(input.input)
  const exists = await db.select({ id: videos.id }).from(videos).where(eq(videos.id, id)).get()
  if (exists) throw conflict('この動画はすでに登録されています')

  const info = (await fetchYouTubeVideos(env.YOUTUBE_API_KEY, [id])).get(id)
  if (!info) throw notFound('動画が見つかりません（削除済み・非公開の可能性があります）')

  const channel = await resolveChannel(db, info.channelId)
  const ownerSingerId = input.ownerSingerId === undefined ? channel.ownerSingerId : input.ownerSingerId

  const [video] = await db
    .insert(videos)
    .values({
      id,
      kind: input.kind,
      ...videoValuesFromInfo(info),
      isOwnChannel: channel.isOwnChannel,
      ownerSingerId,
    })
    .returning()
  if (!video) throw new Error('failed to insert video')

  // 歌ってみたは、動画全体を区間とする歌唱を1件自動で作る
  if (input.kind === 'cover' && info.durationSec > 0) {
    const main = await mainSinger(db)
    const song = input.song ?? { title: guessSongTitle(info.title), artist: '' }
    const songIds = await resolveSongs(env.DB, [song])
    const songId = [...songIds.values()][0]
    if (songId !== undefined) {
      const singerIds = [...new Set([main?.id, ownerSingerId].filter((v): v is number => typeof v === 'number'))]
      const [perf] = await db
        .insert(performances)
        .values({ videoId: id, songId, startSec: 0, endSec: info.durationSec, isCollab: singerIds.length > 1 })
        .returning({ id: performances.id })
      if (perf && singerIds.length > 0) {
        await db.insert(performanceSingers).values(singerIds.map((singerId) => ({ performanceId: perf.id, singerId })))
      }
    }
  }
  return video
}

/**
 * YouTube から取得した情報で動画を更新する（1 回の batch）。
 * 歌ってみたで区間が動画全体（0 秒〜旧い長さ）の歌唱は、新しい長さに合わせる。
 */
async function applyInfos(env: Bindings, ids: string[], infos: Map<string, YouTubeVideoInfo>) {
  const now = nowIso()
  const payload = JSON.stringify(
    ids.map((id) => {
      const info = infos.get(id)
      return info
        ? {
            id,
            status: statusOf(info),
            title: info.title,
            searchText: buildSearchText(info.title),
            channelId: info.channelId,
            channelTitle: info.channelTitle,
            publishedAt: info.publishedAt,
            durationSec: info.durationSec,
            thumbnailUrl: info.thumbnailUrl,
          }
        : { id, status: 'unavailable' }
    }),
  )
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE performances SET end_sec = json_extract(j.value, '$.durationSec'), updated_at = ?1
       FROM json_each(?2) j, videos v
       WHERE v.id = json_extract(j.value, '$.id') AND performances.video_id = v.id
         AND v.kind = 'cover' AND performances.start_sec = 0 AND performances.end_sec = v.duration_sec
         AND json_extract(j.value, '$.durationSec') > 0
         AND json_extract(j.value, '$.durationSec') <> v.duration_sec`,
    ).bind(now, payload),
    env.DB.prepare(
      `UPDATE videos SET
         status = json_extract(j.value, '$.status'),
         title = coalesce(json_extract(j.value, '$.title'), title),
         search_text = coalesce(json_extract(j.value, '$.searchText'), search_text),
         channel_id = coalesce(json_extract(j.value, '$.channelId'), channel_id),
         channel_title = coalesce(json_extract(j.value, '$.channelTitle'), channel_title),
         published_at = coalesce(json_extract(j.value, '$.publishedAt'), published_at),
         is_own_channel = coalesce(
           coalesce(json_extract(j.value, '$.channelId'), channel_id) = (SELECT youtube_channel_id FROM singers WHERE is_main = 1),
           is_own_channel),
         owner_singer_id = coalesce(owner_singer_id,
           (SELECT id FROM singers WHERE youtube_channel_id = coalesce(json_extract(j.value, '$.channelId'), channel_id))),
         duration_sec = coalesce(nullif(json_extract(j.value, '$.durationSec'), 0), duration_sec),
         thumbnail_url = coalesce(json_extract(j.value, '$.thumbnailUrl'), thumbnail_url),
         last_checked_at = ?1,
         updated_at = ?1
       FROM json_each(?2) j
       WHERE videos.id = json_extract(j.value, '$.id')`,
    ).bind(now, payload),
  ])
}

export async function refreshVideo(env: Bindings, videoId: string): Promise<void> {
  const infos = await fetchYouTubeVideos(env.YOUTUBE_API_KEY, [videoId])
  await applyInfos(env, [videoId], infos)
}

/**
 * A-05 動画の公開状態チェック。最後に確認した日時が古い順に、最大 maxRequests × 50 件を照会する。
 * 無料プランのサブリクエスト上限（50）に収まるよう、1 回の実行あたりのリクエスト数を制限する。
 */
export async function checkVideoStatuses(db: Db, env: Bindings, maxRequests = 40) {
  const rows = await db
    .select({ id: videos.id, status: videos.status })
    .from(videos)
    .orderBy(sql`${videos.lastCheckedAt} IS NOT NULL`, asc(videos.lastCheckedAt))
    .limit(maxRequests * YOUTUBE_BATCH_SIZE)

  let checked = 0
  const changed: Array<{ id: string; from: string; to: string }> = []
  for (let i = 0; i < rows.length; i += YOUTUBE_BATCH_SIZE) {
    const chunk = rows.slice(i, i + YOUTUBE_BATCH_SIZE)
    const ids = chunk.map((r) => r.id)
    const infos = await fetchYouTubeVideos(env.YOUTUBE_API_KEY, ids)
    await applyInfos(env, ids, infos)
    checked += ids.length
    for (const row of chunk) {
      const to = statusOf(infos.get(row.id))
      if (to !== row.status) changed.push({ id: row.id, from: row.status, to })
    }
  }
  return { checked, changed }
}
