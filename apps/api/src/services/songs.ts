import type { D1Database } from '@cloudflare/workers-types'
import { asc, eq } from 'drizzle-orm'
import { buildSearchText, normalizeSearchText, type Tag } from '@nico/shared'
import { inJson, type Db } from '../db/client'
import { nowIso, songTags, tags } from '../db/schema'

export interface SongFields {
  title: string
  titleKana?: string | null
  artist: string
  artistKana?: string | null
}

/** search_text と sort_key を計算する */
export function songDerived(f: SongFields) {
  return {
    searchText: buildSearchText(f.title, f.titleKana, f.artist, f.artistKana),
    sortKey: normalizeSearchText(f.titleKana || f.title),
  }
}

export const songKey = (title: string, artist: string) => JSON.stringify([title, artist])

/**
 * (曲名, アーティスト) の組から楽曲 ID を引く。なければ新しく登録する。
 * 2 文の SQL で済ませる（D1 の 1 呼び出しあたりのクエリ数を抑えるため）。
 */
export async function resolveSongs(d1: D1Database, refs: SongFields[]): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  if (refs.length === 0) return result
  const unique = new Map<string, SongFields>()
  for (const r of refs) unique.set(songKey(r.title, r.artist), r)

  const now = nowIso()
  const payload = JSON.stringify(
    [...unique.values()].map((r) => ({
      title: r.title,
      titleKana: r.titleKana ?? null,
      artist: r.artist,
      artistKana: r.artistKana ?? null,
      ...songDerived(r),
    })),
  )
  await d1
    .prepare(
      `INSERT INTO songs (title, title_kana, artist, artist_kana, search_text, sort_key, created_at, updated_at)
       SELECT json_extract(value, '$.title'), json_extract(value, '$.titleKana'),
              json_extract(value, '$.artist'), json_extract(value, '$.artistKana'),
              json_extract(value, '$.searchText'), json_extract(value, '$.sortKey'), ?1, ?1
       FROM json_each(?2) WHERE true
       ON CONFLICT (title, artist) DO NOTHING`,
    )
    .bind(now, payload)
    .run()

  const rows = await d1
    .prepare(
      `SELECT s.id, s.title, s.artist FROM songs s
       INNER JOIN json_each(?1) j
         ON s.title = json_extract(j.value, '$.title') AND s.artist = json_extract(j.value, '$.artist')`,
    )
    .bind(payload)
    .all<{ id: number; title: string; artist: string }>()
  for (const row of rows.results) result.set(songKey(row.title, row.artist), row.id)
  return result
}

/** 楽曲ごとのタグ */
export async function tagsBySong(db: Db, songIds: number[]): Promise<Map<number, Tag[]>> {
  const map = new Map<number, Tag[]>()
  if (songIds.length === 0) return map
  const rows = await db
    .select({ songId: songTags.songId, id: tags.id, name: tags.name })
    .from(songTags)
    .innerJoin(tags, eq(tags.id, songTags.tagId))
    .where(inJson(songTags.songId, songIds))
    .orderBy(asc(tags.name))
  for (const { songId, ...tag } of rows) {
    const list = map.get(songId) ?? []
    list.push(tag)
    map.set(songId, list)
  }
  return map
}
