import { parseIsoDuration, type VideoStatus, type YouTubeVideoInfo } from '@nico/shared'
import { ApiError } from './errors'

const ENDPOINT = 'https://www.googleapis.com/youtube/v3/videos'
export const YOUTUBE_BATCH_SIZE = 50

interface ApiThumbnail {
  url: string
}

interface ApiVideoItem {
  id: string
  snippet?: {
    title: string
    channelId: string
    channelTitle: string
    publishedAt: string
    thumbnails?: Partial<Record<'default' | 'medium' | 'high' | 'standard' | 'maxres', ApiThumbnail>>
  }
  contentDetails?: { duration?: string }
  status?: { embeddable?: boolean; privacyStatus?: string; uploadStatus?: string }
}

/**
 * `videos.list` で動画の情報を取得する（1 リクエスト = 1 unit、最大 50 件）。
 * 結果に含まれない ID は削除済み・非公開とみなせる。
 */
export async function fetchYouTubeVideos(apiKey: string | undefined, ids: string[]): Promise<Map<string, YouTubeVideoInfo>> {
  if (!apiKey) throw new ApiError(500, 'youtube_not_configured', 'YOUTUBE_API_KEY が設定されていません')
  if (ids.length > YOUTUBE_BATCH_SIZE) throw new Error(`ids must be <= ${YOUTUBE_BATCH_SIZE}`)
  const result = new Map<string, YouTubeVideoInfo>()
  if (ids.length === 0) return result

  const url = new URL(ENDPOINT)
  url.searchParams.set('part', 'snippet,contentDetails,status')
  url.searchParams.set('id', ids.join(','))
  url.searchParams.set('maxResults', String(YOUTUBE_BATCH_SIZE))
  url.searchParams.set(
    'fields',
    'items(id,snippet(title,channelId,channelTitle,publishedAt,thumbnails),contentDetails(duration),status(embeddable,privacyStatus,uploadStatus))',
  )
  url.searchParams.set('key', apiKey)

  const res = await fetch(url)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error('YouTube Data API error', res.status, body.slice(0, 500))
    throw new ApiError(502, 'youtube_error', `YouTube Data API の呼び出しに失敗しました（${res.status}）`)
  }
  const data = (await res.json()) as { items?: ApiVideoItem[] }
  for (const item of data.items ?? []) {
    const sn = item.snippet
    if (!sn) continue
    const th = sn.thumbnails ?? {}
    result.set(item.id, {
      id: item.id,
      title: sn.title,
      channelId: sn.channelId,
      channelTitle: sn.channelTitle,
      publishedAt: new Date(sn.publishedAt).toISOString(),
      durationSec: parseIsoDuration(item.contentDetails?.duration ?? ''),
      thumbnailUrl: (th.maxres ?? th.standard ?? th.high ?? th.medium ?? th.default)?.url ?? null,
      embeddable: item.status?.embeddable ?? true,
      privacyStatus: item.status?.privacyStatus ?? 'public',
    })
  }
  return result
}

/** 取得結果から公開状態を判定する */
export function statusOf(info: YouTubeVideoInfo | undefined): VideoStatus {
  if (!info) return 'unavailable'
  if (info.privacyStatus === 'private') return 'unavailable'
  if (!info.embeddable) return 'embed_disabled'
  return 'available'
}

/**
 * 歌ってみた動画のタイトルから曲名を推測する（管理画面の初期値用）。
 * 例: 「【歌ってみた】G4L / 判決にこ」→「G4L」
 */
export function guessSongTitle(videoTitle: string): string {
  const stripped = videoTitle
    .replace(/[【\[][^】\]]*[】\]]/g, ' ')
    .replace(/(歌ってみた|cover(ed)?\s*by.*|covered|cover)/gi, ' ')
  const head = stripped.split(/\s[\/／|｜]\s|[\/／|｜]/)[0] ?? stripped
  const cleaned = head.replace(/[「」『』]/g, '').replace(/\s+/g, ' ').trim()
  return cleaned || videoTitle.trim()
}
