export const VIDEO_KINDS = ['utawaku', 'cover', 'other'] as const
export type VideoKind = (typeof VIDEO_KINDS)[number]

export const VIDEO_KIND_LABELS: Record<VideoKind, string> = {
  utawaku: '歌枠',
  cover: '歌ってみた',
  other: 'その他',
}

export const VIDEO_STATUSES = ['available', 'unavailable', 'embed_disabled'] as const
export type VideoStatus = (typeof VIDEO_STATUSES)[number]

export const VIDEO_STATUS_LABELS: Record<VideoStatus, string> = {
  available: '再生可',
  unavailable: '再生不可（非公開・削除）',
  embed_disabled: '再生不可（埋め込み無効）',
}

export const PLAYLIST_VISIBILITIES = ['private', 'unlisted'] as const
export type PlaylistVisibility = (typeof PLAYLIST_VISIBILITIES)[number]

export const PLAYLIST_VISIBILITY_LABELS: Record<PlaylistVisibility, string> = {
  private: '非公開',
  unlisted: '限定公開',
}

export const SEARCH_SORTS = ['new', 'old', 'title'] as const
export type SearchSort = (typeof SEARCH_SORTS)[number]

export const SEARCH_SORT_LABELS: Record<SearchSort, string> = {
  new: '新しい順',
  old: '古い順',
  title: '曲名順',
}

export const SEARCH_PAGE_SIZE = 50
export const RANDOM_MAX = 100
export const MAX_PLAYLISTS_PER_USER = 100
export const MAX_ITEMS_PER_PLAYLIST = 500
export const MAX_PERFORMANCES_PER_VIDEO = 300

export const SESSION_TTL_SEC = 60 * 60 * 24 * 30
export const SESSION_COOKIE = 'nmp_session'
