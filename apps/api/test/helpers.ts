import { applyD1Migrations, createExecutionContext, env, reset } from 'cloudflare:test'
import worker from '../src/index'
import { sha256Hex } from '../src/lib/crypto'

export { env }

export const ORIGIN = 'http://localhost:3000'

export async function setupDb() {
  await reset()
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
}

interface ApiInit {
  method?: string
  json?: unknown
  cookie?: string
  headers?: Record<string, string>
  /** 既定は localhost（管理 API の開発用バイパスが効く） */
  host?: string
  body?: string
}

export async function api(path: string, init: ApiInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.json !== undefined) headers.set('Content-Type', 'application/json')
  if (init.cookie) headers.set('Cookie', init.cookie)
  const method = init.method ?? (init.json !== undefined ? 'POST' : 'GET')
  if (method !== 'GET' && !headers.has('Origin')) headers.set('Origin', ORIGIN)
  const req = new Request(`http://${init.host ?? 'localhost'}${path}`, {
    method,
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  })
  return worker.fetch(req as never, env as never, createExecutionContext() as never)
}

export async function json<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T
}

export const IDS = {
  nico: 1,
  munya: 2,
  rei: 3,
  utawaku: 'utawaku0001',
  collab: 'collab00001',
  cover: 'cover000001',
}

/** 歌唱者・動画・楽曲を直接登録する（セトリは管理 API で登録する） */
export async function seedBase() {
  const now = new Date().toISOString()
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO singers (id, slug, is_main, name, name_kana, youtube_channel_id, sort_order, created_at, updated_at) VALUES
       (1, 'nico', 1, '判決にこ', 'ジャッジメントにこ', 'UCnico0000000000000000aa', 0, ?1, ?1),
       (2, 'munya', 0, '夜綴むにゃ', NULL, 'UCmunya000000000000000aa', 1, ?1, ?1),
       (3, 'rei', 0, '歌凪れい', NULL, NULL, 2, ?1, ?1)`,
    ).bind(now),
    env.DB.prepare(
      `INSERT INTO videos (id, kind, title, search_text, channel_id, channel_title, is_own_channel, owner_singer_id,
         published_at, duration_sec, thumbnail_url, status, created_at, updated_at) VALUES
       ('utawaku0001', 'utawaku', '【歌枠】まったり歌う', 'まったり', 'UCnico0000000000000000aa', 'にこch', 1, 1, '2026-01-01T12:00:00.000Z', 8000, NULL, 'available', ?1, ?1),
       ('collab00001', 'utawaku', '【コラボ歌枠】むにゃと', 'こらぼ', 'UCmunya000000000000000aa', 'むにゃch', 0, 2, '2026-02-01T12:00:00.000Z', 4000, NULL, 'available', ?1, ?1),
       ('cover000001', 'cover', '【歌ってみた】G4L', 'g4l', 'UCnico0000000000000000aa', 'にこch', 1, 1, '2025-12-01T12:00:00.000Z', 240, NULL, 'available', ?1, ?1)`,
    ).bind(now),
    env.DB.prepare(
      `INSERT INTO songs (id, title, title_kana, artist, artist_kana, search_text, sort_key, created_at, updated_at) VALUES
       (1, 'カタオモイ', NULL, 'Aimer', 'えめ', 'かたおもい' || char(1) || 'aimer' || char(1) || 'えめ', 'かたおもい', ?1, ?1),
       (2, '星間飛行', 'せいかんひこう', 'ランカ・リー', NULL, '星間飛行' || char(1) || 'せいかんひこう' || char(1) || 'らんか・りー', 'せいかんひこう', ?1, ?1)`,
    ).bind(now),
  ])
}

/** 標準的なセトリを登録する */
export async function seedSetlists() {
  let res = await api(`/api/admin/videos/${IDS.utawaku}/performances`, {
    method: 'PUT',
    json: {
      performances: [
        { songId: 1, startSec: 478, endSec: 712, singerIds: [IDS.nico] },
        { songId: 2, startSec: 966, endSec: 1172, singerIds: [IDS.nico], note: '2番まで' },
        { song: { title: 'ふわふわ時間', artist: '放課後ティータイム' }, startSec: 1450, endSec: 1680, singerIds: [IDS.nico] },
      ],
    },
  })
  if (res.status !== 200) throw new Error(`seed utawaku failed: ${await res.text()}`)
  res = await api(`/api/admin/videos/${IDS.collab}/performances`, {
    method: 'PUT',
    json: {
      performances: [
        { songId: 1, startSec: 100, endSec: 300, singerIds: [IDS.nico, IDS.munya] },
        { song: { title: 'G4L', artist: '' }, startSec: 400, endSec: 600, singerIds: [IDS.nico, IDS.munya, IDS.rei] },
      ],
    },
  })
  if (res.status !== 200) throw new Error(`seed collab failed: ${await res.text()}`)
  res = await api(`/api/admin/videos/${IDS.cover}/performances`, {
    method: 'PUT',
    json: { performances: [{ song: { title: 'G4L', artist: '' }, startSec: 0, endSec: 240, singerIds: [IDS.nico] }] },
  })
  if (res.status !== 200) throw new Error(`seed cover failed: ${await res.text()}`)
}

/** ユーザーとセッションを直接作り、Cookie を返す */
export async function loginAs(sub: string, name = 'テストユーザー'): Promise<string> {
  const now = new Date().toISOString()
  const user = await env.DB.prepare(
    `INSERT INTO users (google_sub, display_name, created_at, updated_at) VALUES (?1, ?2, ?3, ?3) RETURNING id`,
  )
    .bind(sub, name, now)
    .first<{ id: number }>()
  const token = `token-${sub}`
  const expires = new Date(Date.now() + 30 * 86400_000).toISOString()
  await env.DB.prepare(`INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)`)
    .bind(await sha256Hex(token), user!.id, expires, now)
    .run()
  return `nmp_session=${token}`
}

/** YouTube Data API のレスポンスを作る */
export function youtubeItem(id: string, opts: { title?: string; channelId?: string; duration?: string; embeddable?: boolean; privacyStatus?: string } = {}) {
  return {
    id,
    snippet: {
      title: opts.title ?? `動画 ${id}`,
      channelId: opts.channelId ?? 'UCnico0000000000000000aa',
      channelTitle: 'にこch',
      publishedAt: '2026-03-01T10:00:00Z',
      thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } },
    },
    contentDetails: { duration: opts.duration ?? 'PT4M5S' },
    status: { embeddable: opts.embeddable ?? true, privacyStatus: opts.privacyStatus ?? 'public' },
  }
}
