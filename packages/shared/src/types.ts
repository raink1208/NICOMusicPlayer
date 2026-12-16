import type { PlaylistVisibility, VideoKind, VideoStatus } from './constants'

export interface SingerSummary {
  id: number
  slug: string
  name: string
  isMain: boolean
  themeColor: string | null
}

export interface Singer extends SingerSummary {
  nameKana: string | null
  youtubeChannelId: string | null
  iconUrl: string | null
  sortOrder: number
}

/** サイト全体の集計（トップページのプロフィール用） */
export interface SiteStats {
  /** 登録されている歌枠の本数（再生不可の動画も含む） */
  utawakuCount: number
  /** 歌唱が 1 件以上ある楽曲の数（同じ曲は 1 曲と数える） */
  songCount: number
}

export interface VideoSummary {
  id: string
  kind: VideoKind
  title: string
  channelTitle: string
  isOwnChannel: boolean
  thumbnailUrl: string | null
  status: VideoStatus
  publishedAt: string
}

export interface Video extends VideoSummary {
  channelId: string
  ownerSingerId: number | null
  durationSec: number
  lastCheckedAt: string | null
}

export interface SongSummary {
  id: number
  title: string
  artist: string
}

export interface Tag {
  id: number
  name: string
}

export interface Song extends SongSummary {
  titleKana: string | null
  artistKana: string | null
  tags: Tag[]
}

export interface Performance {
  id: number
  video: VideoSummary
  song: SongSummary
  singers: SingerSummary[]
  startSec: number
  endSec: number
  note: string | null
}

export interface PerformancePage {
  items: Performance[]
  nextCursor: string | null
}

export interface User {
  id: number
  displayName: string | null
  avatarUrl: string | null
}

export interface PlaylistSummary {
  publicId: string
  title: string
  description: string
  visibility: PlaylistVisibility
  itemCount: number
  thumbnailUrl: string | null
  updatedAt: string
}

export interface PlaylistDetail extends PlaylistSummary {
  isOwner: boolean
  ownerName: string | null
  items: Performance[]
}

export interface YouTubeVideoInfo {
  id: string
  title: string
  channelId: string
  channelTitle: string
  publishedAt: string
  durationSec: number
  thumbnailUrl: string | null
  embeddable: boolean
  privacyStatus: string
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown }
}
