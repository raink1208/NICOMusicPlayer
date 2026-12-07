import { asc, desc, eq, sql } from 'drizzle-orm'
import { MAX_ITEMS_PER_PLAYLIST, type PlaylistSummary } from '@nico/shared'
import { inJson, type Db } from '../db/client'
import { performances, playlistItems, playlists, type PlaylistRow } from '../db/schema'
import type { Bindings } from '../env'
import { badRequest } from '../lib/errors'

const summaryFields = {
  playlist: playlists,
  itemCount: sql<number>`(SELECT count(*) FROM playlist_items i WHERE i.playlist_id = "playlists"."id")`,
  thumbnailUrl: sql<string | null>`(
    SELECT v.thumbnail_url FROM playlist_items i
    INNER JOIN performances pf ON pf.id = i.performance_id
    INNER JOIN videos v ON v.id = pf.video_id
    WHERE i.playlist_id = "playlists"."id" ORDER BY i.position LIMIT 1)`,
}

function toSummary(row: { playlist: PlaylistRow; itemCount: number; thumbnailUrl: string | null }): PlaylistSummary {
  return {
    publicId: row.playlist.publicId,
    title: row.playlist.title,
    description: row.playlist.description,
    visibility: row.playlist.visibility,
    itemCount: row.itemCount,
    thumbnailUrl: row.thumbnailUrl,
    updatedAt: row.playlist.updatedAt,
  }
}

export async function listPlaylistsOfUser(db: Db, userId: number): Promise<PlaylistSummary[]> {
  const rows = await db
    .select(summaryFields)
    .from(playlists)
    .where(eq(playlists.userId, userId))
    .orderBy(desc(playlists.updatedAt))
  return rows.map(toSummary)
}

export async function playlistSummary(db: Db, id: number): Promise<PlaylistSummary> {
  const row = await db.select(summaryFields).from(playlists).where(eq(playlists.id, id)).get()
  if (!row) throw new Error('playlist not found')
  return toSummary(row)
}

export async function playlistItemIds(db: Db, playlistId: number): Promise<number[]> {
  const rows = await db
    .select({ performanceId: playlistItems.performanceId })
    .from(playlistItems)
    .where(eq(playlistItems.playlistId, playlistId))
    .orderBy(asc(playlistItems.position))
  return rows.map((r) => r.performanceId)
}

/** 存在する歌唱 ID だけを、順序を保って残す */
async function existingIds(db: Db, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return []
  const found = new Set(
    (await db.select({ id: performances.id }).from(performances).where(inJson(performances.id, [...new Set(ids)]))).map(
      (r) => r.id,
    ),
  )
  return ids.filter((id) => found.has(id))
}

/** 全件置き換え（並べ替え・削除） */
export async function replaceItems(db: Db, env: Bindings, playlistId: number, ids: number[]) {
  const valid = await existingIds(db, ids)
  if (valid.length > MAX_ITEMS_PER_PLAYLIST) throw badRequest(`1つのプレイリストに入れられるのは ${MAX_ITEMS_PER_PLAYLIST} 曲までです`)
  const now = new Date().toISOString()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM playlist_items WHERE playlist_id = ?1').bind(playlistId),
    env.DB.prepare(
      `INSERT INTO playlist_items (playlist_id, position, performance_id)
       SELECT ?1, key, value FROM json_each(?2)`,
    ).bind(playlistId, JSON.stringify(valid)),
    env.DB.prepare('UPDATE playlists SET updated_at = ?2 WHERE id = ?1').bind(playlistId, now),
  ])
  return valid.length
}

/** 末尾に追加 */
export async function appendItems(db: Db, env: Bindings, playlistId: number, ids: number[]) {
  const valid = await existingIds(db, ids)
  const current = await db
    .select({ count: sql<number>`count(*)`, maxPos: sql<number | null>`max(${playlistItems.position})` })
    .from(playlistItems)
    .where(eq(playlistItems.playlistId, playlistId))
    .get()
  const count = current?.count ?? 0
  if (count + valid.length > MAX_ITEMS_PER_PLAYLIST) {
    throw badRequest(`1つのプレイリストに入れられるのは ${MAX_ITEMS_PER_PLAYLIST} 曲までです`)
  }
  const offset = (current?.maxPos ?? -1) + 1
  const now = new Date().toISOString()
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO playlist_items (playlist_id, position, performance_id)
       SELECT ?1, ?2 + key, value FROM json_each(?3)`,
    ).bind(playlistId, offset, JSON.stringify(valid)),
    env.DB.prepare('UPDATE playlists SET updated_at = ?2 WHERE id = ?1').bind(playlistId, now),
  ])
  return count + valid.length
}
