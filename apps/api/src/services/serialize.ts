import type { Singer, SingerSummary, Song, Tag, Video, VideoSummary } from '@nico/shared'
import type { SingerRow, SongRow, VideoRow } from '../db/schema'

export function toSingerSummary(row: SingerRow): SingerSummary {
  return { id: row.id, slug: row.slug, name: row.name, isMain: row.isMain, themeColor: row.themeColor }
}

export function toSinger(row: SingerRow): Singer {
  return {
    ...toSingerSummary(row),
    nameKana: row.nameKana,
    youtubeChannelId: row.youtubeChannelId,
    iconUrl: row.iconUrl,
    sortOrder: row.sortOrder,
  }
}

export function toVideoSummary(row: VideoRow): VideoSummary {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    channelTitle: row.channelTitle,
    isOwnChannel: row.isOwnChannel,
    thumbnailUrl: row.thumbnailUrl,
    status: row.status,
    publishedAt: row.publishedAt,
  }
}

export function toVideo(row: VideoRow): Video {
  return {
    ...toVideoSummary(row),
    channelId: row.channelId,
    ownerSingerId: row.ownerSingerId,
    durationSec: row.durationSec,
    lastCheckedAt: row.lastCheckedAt,
  }
}

export function toSong(row: SongRow, tags: Tag[]): Song {
  return {
    id: row.id,
    title: row.title,
    titleKana: row.titleKana,
    artist: row.artist,
    artistKana: row.artistKana,
    tags,
  }
}
