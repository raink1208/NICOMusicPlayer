import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { PLAYLIST_VISIBILITIES, VIDEO_KINDS, VIDEO_STATUSES } from '@nico/shared'

export const nowIso = () => new Date().toISOString()

const timestamps = {
  createdAt: text('created_at').notNull().$defaultFn(nowIso),
  updatedAt: text('updated_at').notNull().$defaultFn(nowIso).$onUpdateFn(nowIso),
}

export const singers = sqliteTable(
  'singers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    slug: text('slug').notNull().unique(),
    isMain: integer('is_main', { mode: 'boolean' }).notNull().default(false),
    name: text('name').notNull(),
    nameKana: text('name_kana'),
    youtubeChannelId: text('youtube_channel_id').unique(),
    iconUrl: text('icon_url'),
    themeColor: text('theme_color'),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    // メイン歌唱者は1人だけ
    uniqueIndex('singers_single_main').on(t.isMain).where(sql`is_main = 1`),
  ],
)

export const videos = sqliteTable(
  'videos',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: VIDEO_KINDS }).notNull(),
    title: text('title').notNull(),
    /** 正規化した動画タイトル（キーワード検索用） */
    searchText: text('search_text').notNull().default(''),
    channelId: text('channel_id').notNull(),
    channelTitle: text('channel_title').notNull().default(''),
    isOwnChannel: integer('is_own_channel', { mode: 'boolean' }).notNull().default(false),
    ownerSingerId: integer('owner_singer_id').references(() => singers.id, { onDelete: 'set null' }),
    publishedAt: text('published_at').notNull(),
    durationSec: integer('duration_sec').notNull().default(0),
    thumbnailUrl: text('thumbnail_url'),
    status: text('status', { enum: VIDEO_STATUSES }).notNull().default('available'),
    lastCheckedAt: text('last_checked_at'),
    ...timestamps,
  },
  (t) => [
    index('videos_published_at').on(t.publishedAt, t.id),
    index('videos_status').on(t.status),
    index('videos_last_checked_at').on(t.lastCheckedAt),
    index('videos_channel_id').on(t.channelId),
  ],
)

export const songs = sqliteTable(
  'songs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    titleKana: text('title_kana'),
    artist: text('artist').notNull().default(''),
    artistKana: text('artist_kana'),
    /** 正規化した検索用の文字列（曲名・読み・アーティスト・読みを連結） */
    searchText: text('search_text').notNull(),
    /** 曲名順の並べ替えに使うキー（読み、なければ曲名を正規化したもの） */
    sortKey: text('sort_key').notNull(),
    ...timestamps,
  },
  (t) => [unique('songs_title_artist').on(t.title, t.artist), index('songs_sort_key').on(t.sortKey)],
)

export const performances = sqliteTable(
  'performances',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    videoId: text('video_id')
      .notNull()
      .references(() => videos.id, { onDelete: 'cascade' }),
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id),
    startSec: integer('start_sec').notNull(),
    endSec: integer('end_sec').notNull(),
    note: text('note'),
    /** 歌唱者が2人以上なら true（セトリ保存時に更新する） */
    isCollab: integer('is_collab', { mode: 'boolean' }).notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique('performances_video_start').on(t.videoId, t.startSec),
    index('performances_song_id').on(t.songId),
    check('performances_range', sql`${t.startSec} < ${t.endSec}`),
  ],
)

export const performanceSingers = sqliteTable(
  'performance_singers',
  {
    performanceId: integer('performance_id')
      .notNull()
      .references(() => performances.id, { onDelete: 'cascade' }),
    singerId: integer('singer_id')
      .notNull()
      .references(() => singers.id),
  },
  (t) => [primaryKey({ columns: [t.performanceId, t.singerId] }), index('performance_singers_singer_id').on(t.singerId)],
)

export const tags = sqliteTable('tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
})

export const songTags = sqliteTable(
  'song_tags',
  {
    songId: integer('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.songId, t.tagId] }), index('song_tags_tag_id').on(t.tagId)],
)

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  googleSub: text('google_sub').notNull().unique(),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  ...timestamps,
})

export const sessions = sqliteTable(
  'sessions',
  {
    /** セッショントークンの SHA-256 ハッシュ（hex） */
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
  },
  (t) => [index('sessions_user_id').on(t.userId), index('sessions_expires_at').on(t.expiresAt)],
)

export const playlists = sqliteTable(
  'playlists',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    publicId: text('public_id').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    visibility: text('visibility', { enum: PLAYLIST_VISIBILITIES }).notNull().default('private'),
    ...timestamps,
  },
  (t) => [index('playlists_user_id').on(t.userId, t.updatedAt)],
)

export const playlistItems = sqliteTable(
  'playlist_items',
  {
    playlistId: integer('playlist_id')
      .notNull()
      .references(() => playlists.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    performanceId: integer('performance_id')
      .notNull()
      .references(() => performances.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.playlistId, t.position] }),
    index('playlist_items_performance_id').on(t.performanceId),
  ],
)

export type SingerRow = typeof singers.$inferSelect
export type VideoRow = typeof videos.$inferSelect
export type SongRow = typeof songs.$inferSelect
export type PerformanceRow = typeof performances.$inferSelect
export type UserRow = typeof users.$inferSelect
export type PlaylistRow = typeof playlists.$inferSelect
