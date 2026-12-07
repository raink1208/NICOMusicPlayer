import { z } from 'zod'
import {
  MAX_ITEMS_PER_PLAYLIST,
  MAX_PERFORMANCES_PER_VIDEO,
  PLAYLIST_VISIBILITIES,
  RANDOM_MAX,
  SEARCH_PAGE_SIZE,
  SEARCH_SORTS,
  VIDEO_KINDS,
} from './constants'

/** クエリ文字列の「1つまたは複数」の値を配列にそろえる。 */
const stringList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter((s) => s !== ''))

const intList = stringList.pipe(z.array(z.coerce.number<string>().int().positive()))

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v)

const dateString = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 形式で指定してください')
    .optional(),
)

/** 空文字を null にする任意のテキスト */
const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  )

export const videoKindSchema = z.enum(VIDEO_KINDS)
export const playlistVisibilitySchema = z.enum(PLAYLIST_VISIBILITIES)

// ---- 公開 API ----

export const performanceFilterSchema = z.object({
  q: z.preprocess(emptyToUndefined, z.string().max(200).optional()),
  /** 歌唱者のスラッグ（複数指定はいずれかを含む） */
  singer: stringList,
  collab: z.preprocess(emptyToUndefined, z.enum(['solo', 'collab']).optional()),
  channel: z.preprocess(emptyToUndefined, z.enum(['own', 'other']).optional()),
  kind: z.preprocess(emptyToUndefined, videoKindSchema.optional()),
  /** タグ ID（複数指定はいずれかを含む） */
  tag: intList,
  from: dateString,
  to: dateString,
})
export type PerformanceFilter = z.output<typeof performanceFilterSchema>

export const performanceSearchQuerySchema = performanceFilterSchema.extend({
  sort: z.preprocess(emptyToUndefined, z.enum(SEARCH_SORTS).default('new')),
  cursor: z.preprocess(emptyToUndefined, z.string().max(500).optional()),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(SEARCH_PAGE_SIZE).default(SEARCH_PAGE_SIZE),
  ),
})
export type PerformanceSearchQuery = z.output<typeof performanceSearchQuerySchema>

export const randomQuerySchema = performanceFilterSchema.extend({
  count: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(RANDOM_MAX).default(20)),
})

export const videoListQuerySchema = z.object({
  kind: z.preprocess(emptyToUndefined, videoKindSchema.optional()),
  /** 歌唱者のスラッグ。その歌唱者が歌った歌唱を含む動画に絞る */
  singer: z.preprocess(emptyToUndefined, z.string().max(64).optional()),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
})

// ---- プレイリスト API ----

const performanceIds = z.array(z.number().int().positive()).max(MAX_ITEMS_PER_PLAYLIST)

export const playlistCreateSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().max(1000).optional().default(''),
  visibility: playlistVisibilitySchema.optional().default('private'),
  performanceIds: performanceIds.optional().default([]),
})

export const playlistUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    description: z.string().max(1000),
    visibility: playlistVisibilitySchema,
  })
  .partial()

export const playlistItemsSchema = z.object({ performanceIds })

// ---- 管理 API ----

const nullableWhenBlank = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable().optional())

export const singerInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  nameKana: optionalText(100),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'スラッグは半角英小文字・数字・ハイフンで入力してください'),
  youtubeChannelId: nullableWhenBlank(
    z
      .string()
      .trim()
      .regex(/^UC[A-Za-z0-9_-]{22}$/, 'チャンネル ID は UC から始まる 24 文字です'),
  ),
  iconUrl: nullableWhenBlank(z.url().max(500)),
  themeColor: nullableWhenBlank(z.string().regex(/^#[0-9a-fA-F]{6}$/, '#RRGGBB 形式で入力してください')),
  sortOrder: z.number().int().optional().default(0),
})
export const singerUpdateSchema = singerInputSchema.partial()

export const videoLookupSchema = z.object({ input: z.string().trim().min(1).max(500) })

export const videoCreateSchema = z.object({
  input: z.string().trim().min(1).max(500),
  kind: videoKindSchema,
  ownerSingerId: z.number().int().positive().nullable().optional(),
})

export const videoUpdateSchema = z
  .object({
    kind: videoKindSchema,
    ownerSingerId: z.number().int().positive().nullable(),
    /** YouTube から情報を取得し直す */
    refresh: z.boolean(),
  })
  .partial()

export const songRefSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().max(200).default(''),
  titleKana: optionalText(200),
  artistKana: optionalText(200),
})

export const setlistRowSchema = z
  .object({
    /** 既存の歌唱を更新する場合は ID を指定する（プレイリストからの参照を保つため） */
    id: z.number().int().positive().optional(),
    songId: z.number().int().positive().optional(),
    song: songRefSchema.optional(),
    startSec: z.number().int().min(0),
    endSec: z.number().int().min(1),
    singerIds: z.array(z.number().int().positive()).min(1).max(50),
    note: optionalText(200),
  })
  .refine((r) => r.startSec < r.endSec, { message: '開始秒は終了秒より前にしてください', path: ['endSec'] })
  .refine((r) => (r.songId === undefined) !== (r.song === undefined), {
    message: 'songId と song のどちらか一方を指定してください',
    path: ['songId'],
  })

export const setlistSchema = z.object({
  performances: z.array(setlistRowSchema).max(MAX_PERFORMANCES_PER_VIDEO),
})
export type SetlistInput = z.output<typeof setlistSchema>

export const songInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  titleKana: optionalText(200),
  artist: z.string().trim().max(200).default(''),
  artistKana: optionalText(200),
  tagIds: z.array(z.number().int().positive()).max(50).optional(),
})
export const songUpdateSchema = songInputSchema.partial()

export const songListQuerySchema = z.object({
  q: z.preprocess(emptyToUndefined, z.string().max(200).optional()),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(500).default(100)),
})

export const songMergeSchema = z.object({ intoId: z.number().int().positive() })

export const tagInputSchema = z.object({ name: z.string().trim().min(1).max(50) })
