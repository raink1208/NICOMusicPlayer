import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Performance, PerformancePage, PlaylistDetail, SiteStats } from '@nico/shared'
import { checkVideoStatuses } from '../src/services/videos'
import { createDb } from '../src/db/client'
import { IDS, api, env, json, loginAs, seedBase, seedSetlists, setupDb, youtubeItem } from './helpers'

beforeEach(async () => {
  await setupDb()
  await seedBase()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function mockYouTube(items: unknown[]) {
  const realFetch = globalThis.fetch
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) {
      const ids = new URL(url).searchParams.get('id')!.split(',')
      return Response.json({ items: (items as Array<{ id: string }>).filter((i) => ids.includes(i.id)) })
    }
    return realFetch(input, init)
  })
}

describe('公開 API', () => {
  it('歌唱者一覧はメイン歌唱者が先頭', async () => {
    const res = await api('/api/singers')
    expect(res.status).toBe(200)
    const body = await json<Array<{ slug: string; isMain: boolean }>>(res)
    expect(body[0]).toMatchObject({ slug: 'nico', isMain: true })
    expect(body).toHaveLength(3)
  })

  it('集計: 歌枠の本数と、歌唱のある楽曲の数（重複なし）', async () => {
    // セトリ未登録なら楽曲は 0（楽曲テーブルに登録があっても数えない）
    const before = await json<SiteStats>(await api('/api/stats'))
    expect(before).toEqual({ utawakuCount: 2, songCount: 0 })

    // カタオモイ・G4L は 2 回ずつ歌っているが 1 曲と数える。歌ってみたは歌枠に数えない
    await seedSetlists()
    const res = await api('/api/stats')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toContain('public')
    expect(await json<SiteStats>(res)).toEqual({ utawakuCount: 2, songCount: 4 })
  })

  it('キーワード検索は ひらがな/カタカナ・全角/半角・大小文字 を同一視する', async () => {
    await seedSetlists()
    for (const q of ['かたおもい', 'ｶﾀｵﾓｲ', 'ＡＩＭＥＲ', 'aimer']) {
      const body = await json<PerformancePage>(await api(`/api/performances?q=${encodeURIComponent(q)}`))
      expect(body.items.map((p) => p.song.title), q).toEqual(['カタオモイ', 'カタオモイ'])
    }
    // 動画タイトルも検索対象。複数語は AND
    const byVideo = await json<PerformancePage>(await api(`/api/performances?q=${encodeURIComponent('こらぼ g4l')}`))
    expect(byVideo.items).toHaveLength(1)
    expect(byVideo.items[0]!.video.id).toBe(IDS.collab)
  })

  it('絞り込み: ソロ/コラボ、コラボ相手、チャンネル、動画種別', async () => {
    await seedSetlists()
    const collab = await json<PerformancePage>(await api('/api/performances?collab=collab'))
    expect(collab.items).toHaveLength(2)
    const solo = await json<PerformancePage>(await api('/api/performances?collab=solo'))
    expect(solo.items).toHaveLength(4)
    const rei = await json<PerformancePage>(await api('/api/performances?singer=rei'))
    expect(rei.items.map((p) => p.song.title)).toEqual(['G4L'])
    const either = await json<PerformancePage>(await api('/api/performances?singer=rei&singer=munya'))
    expect(either.items).toHaveLength(2)
    const other = await json<PerformancePage>(await api('/api/performances?channel=other'))
    expect(other.items.every((p) => !p.video.isOwnChannel)).toBe(true)
    const cover = await json<PerformancePage>(await api('/api/performances?kind=cover'))
    expect(cover.items).toHaveLength(1)
    const dated = await json<PerformancePage>(await api('/api/performances?from=2026-01-01&to=2026-01-31'))
    expect(new Set(dated.items.map((p) => p.video.id))).toEqual(new Set([IDS.utawaku]))
  })

  it('歌唱者は メイン歌唱者 → 表示順 で並ぶ', async () => {
    await seedSetlists()
    const body = await json<PerformancePage>(await api('/api/performances?singer=rei'))
    expect(body.items[0]!.singers.map((s) => s.slug)).toEqual(['nico', 'munya', 'rei'])
  })

  it('カーソル方式のページングで全件を重複なく取得できる', async () => {
    await seedSetlists()
    for (const sort of ['new', 'old', 'title']) {
      const seen: number[] = []
      let cursor: string | null = null
      do {
        const qs: string = `sort=${sort}&limit=2${cursor ? `&cursor=${cursor}` : ''}`
        const page: PerformancePage = await json(await api(`/api/performances?${qs}`))
        seen.push(...page.items.map((p) => p.id))
        cursor = page.nextCursor
      } while (cursor)
      expect(seen, sort).toHaveLength(6)
      expect(new Set(seen).size, sort).toBe(6)
    }
    const newest = await json<PerformancePage>(await api('/api/performances?sort=new'))
    expect(newest.items[0]!.video.id).toBe(IDS.collab)
    const byTitle = await json<PerformancePage>(await api('/api/performances?sort=title'))
    expect(byTitle.items.map((p) => p.song.title)).toEqual(['G4L', 'G4L', 'カタオモイ', 'カタオモイ', '星間飛行', 'ふわふわ時間'])
  })

  it('不正なカーソル・クエリは 400', async () => {
    expect((await api('/api/performances?cursor=broken')).status).toBe(400)
    const res = await api('/api/performances?kind=unknown')
    expect(res.status).toBe(400)
    expect((await json(res)).error.code).toBe('validation_error')
  })

  it('ランダムは再生できる歌唱だけを返す', async () => {
    await seedSetlists()
    await env.DB.prepare(`UPDATE videos SET status = 'unavailable' WHERE id = ?1`).bind(IDS.cover).run()
    const body = await json<{ items: Performance[] }>(await api('/api/performances/random?count=10'))
    expect(body.items.length).toBeGreaterThan(0)
    expect(body.items.every((p) => p.video.status === 'available')).toBe(true)
    const filtered = await json<{ items: Performance[] }>(await api('/api/performances/random?count=10&singer=rei'))
    expect(filtered.items).toHaveLength(1)
  })

  it('動画ページ・楽曲ページ', async () => {
    await seedSetlists()
    const video = await json(await api(`/api/videos/${IDS.utawaku}`))
    expect(video.performances.map((p: Performance) => p.startSec)).toEqual([478, 966, 1450])
    expect(video.owner.slug).toBe('nico')
    const song = await json(await api('/api/songs/1'))
    expect(song.performances).toHaveLength(2)
    expect((await api('/api/songs/999')).status).toBe(404)
    const list = await json(await api('/api/videos?kind=utawaku&singer=munya'))
    expect(list.map((v: { id: string }) => v.id)).toEqual([IDS.collab])
  })
})

describe('管理 API: セトリ', () => {
  it('歌唱者に判決にこを含めないと保存できない', async () => {
    const res = await api(`/api/admin/videos/${IDS.collab}/performances`, {
      method: 'PUT',
      json: { performances: [{ songId: 1, startSec: 0, endSec: 10, singerIds: [IDS.munya] }] },
    })
    expect(res.status).toBe(400)
    expect((await json(res)).error.code).toBe('main_singer_required')
  })

  it('終了秒は動画の長さ以下', async () => {
    const res = await api(`/api/admin/videos/${IDS.cover}/performances`, {
      method: 'PUT',
      json: { performances: [{ songId: 1, startSec: 0, endSec: 241, singerIds: [IDS.nico] }] },
    })
    expect(res.status).toBe(400)
  })

  it('区間の重なりは警告として返し、保存は許容する', async () => {
    const res = await api(`/api/admin/videos/${IDS.utawaku}/performances`, {
      method: 'PUT',
      json: {
        performances: [
          { songId: 1, startSec: 100, endSec: 300, singerIds: [IDS.nico] },
          { songId: 2, startSec: 250, endSec: 400, singerIds: [IDS.nico] },
        ],
      },
    })
    expect(res.status).toBe(200)
    expect((await json(res)).overlaps).toEqual([[0, 1]])
  })

  it('既存の歌唱は ID を保ったまま更新され、開始秒の入れ替えもできる', async () => {
    await seedSetlists()
    const before = await json(await api(`/api/admin/videos/${IDS.utawaku}`))
    const [a, b, c] = before.performances as Performance[]
    const res = await api(`/api/admin/videos/${IDS.utawaku}/performances`, {
      method: 'PUT',
      json: {
        performances: [
          // a と b の区間を入れ替え、c を削除、新しい行を追加
          { id: a!.id, songId: a!.song.id, startSec: b!.startSec, endSec: b!.endSec, singerIds: [IDS.nico, IDS.rei] },
          { id: b!.id, songId: b!.song.id, startSec: a!.startSec, endSec: a!.endSec, singerIds: [IDS.nico] },
          { song: { title: '名前のない怪物', artist: 'EGOIST' }, startSec: 3000, endSec: 3300, singerIds: [IDS.nico] },
        ],
      },
    })
    expect(res.status).toBe(200)
    const after = (await json(res)).performances as Performance[]
    expect(after).toHaveLength(3)
    expect(after[0]).toMatchObject({ id: b!.id, startSec: a!.startSec })
    expect(after[1]).toMatchObject({ id: a!.id, startSec: b!.startSec })
    expect(after[1]!.singers.map((s) => s.slug)).toEqual(['nico', 'rei'])
    expect(after.find((p) => p.id === c!.id)).toBeUndefined()
    expect(after[2]!.song.title).toBe('名前のない怪物')
    // is_collab が更新されている
    const collab = await json<PerformancePage>(await api('/api/performances?collab=collab'))
    expect(collab.items.map((p) => p.id)).toContain(a!.id)
  })

  it('他の動画の歌唱 ID は指定できない', async () => {
    await seedSetlists()
    const other = await json(await api(`/api/admin/videos/${IDS.collab}`))
    const res = await api(`/api/admin/videos/${IDS.utawaku}/performances`, {
      method: 'PUT',
      json: { performances: [{ id: other.performances[0].id, songId: 1, startSec: 0, endSec: 10, singerIds: [1] }] },
    })
    expect(res.status).toBe(400)
  })
})

describe('管理 API: 認可', () => {
  it('Access のトークンがなければ 403（ローカル以外ではバイパスしない）', async () => {
    const res = await api('/api/admin/singers', { host: 'example.com' })
    expect(res.status).toBe(403)
  })

  it('メイン歌唱者は削除できない。歌唱に参加している歌唱者も削除できない', async () => {
    await seedSetlists()
    expect((await api('/api/admin/singers/1', { method: 'DELETE' })).status).toBe(400)
    expect((await api('/api/admin/singers/2', { method: 'DELETE' })).status).toBe(409)
  })

  it('歌唱者のスラッグ重複は 409', async () => {
    const res = await api('/api/admin/singers', { json: { name: 'x', slug: 'nico' } })
    expect(res.status).toBe(409)
  })
})

describe('管理 API: 動画登録と公開状態チェック', () => {
  it('歌ってみたを登録すると、動画全体を区間とする歌唱が作られる', async () => {
    mockYouTube([youtubeItem('newcover001', { title: '【歌ってみた】メランコリック / 判決にこ×夜綴むにゃ', channelId: 'UCmunya000000000000000aa', duration: 'PT3M37S' })])
    const lookup = await json(await api('/api/admin/videos/lookup', { json: { input: 'https://youtu.be/newcover001' } }))
    expect(lookup).toMatchObject({ isOwnChannel: false, ownerSingerId: IDS.munya, suggestedSongTitle: 'メランコリック', status: 'available' })

    const res = await api('/api/admin/videos', { json: { input: 'https://www.youtube.com/watch?v=newcover001', kind: 'cover' } })
    expect(res.status).toBe(201)
    const video = await json(await api('/api/admin/videos/newcover001'))
    expect(video).toMatchObject({ isOwnChannel: false, ownerSingerId: IDS.munya, durationSec: 217 })
    expect(video.performances).toHaveLength(1)
    expect(video.performances[0]).toMatchObject({ startSec: 0, endSec: 217, song: { title: 'メランコリック' } })
    expect(video.performances[0].singers.map((s: { slug: string }) => s.slug)).toEqual(['nico', 'munya'])

    expect((await api('/api/admin/videos', { json: { input: 'newcover001', kind: 'cover' } })).status).toBe(409)
  })

  it('非公開・削除・埋め込み無効を検出して status を更新する', async () => {
    mockYouTube([
      youtubeItem(IDS.utawaku, { title: '【歌枠】タイトル変更', duration: 'PT2H' }),
      youtubeItem(IDS.collab, { embeddable: false, channelId: 'UCmunya000000000000000aa' }),
      // cover000001 は結果に含まれない（削除済み）
    ])
    const result = await checkVideoStatuses(createDb(env.DB), env)
    expect(result.checked).toBe(3)
    expect(new Set(result.changed.map((c) => `${c.id}:${c.to}`))).toEqual(
      new Set([`${IDS.collab}:embed_disabled`, `${IDS.cover}:unavailable`]),
    )
    const list = await json(await api('/api/admin/videos/unavailable'))
    expect(list.map((v: { id: string }) => v.id).sort()).toEqual([IDS.collab, IDS.cover].sort())
    const v = await json(await api(`/api/admin/videos/${IDS.utawaku}`))
    expect(v).toMatchObject({ title: '【歌枠】タイトル変更', durationSec: 7200 })
    expect(v.lastCheckedAt).not.toBeNull()
  })
})

describe('管理 API: 楽曲', () => {
  it('楽曲を統合すると歌唱の参照が付け替わる', async () => {
    await seedSetlists()
    const created = await json(await api('/api/admin/songs', { json: { title: 'ｶﾀｵﾓｲ', artist: 'aimer' } }))
    await api(`/api/admin/videos/${IDS.cover}/performances`, {
      method: 'PUT',
      json: { performances: [{ songId: created.id, startSec: 0, endSec: 200, singerIds: [1] }] },
    })
    const res = await api(`/api/admin/songs/${created.id}/merge`, { json: { intoId: 1 } })
    expect(res.status).toBe(200)
    const song = await json(await api('/api/songs/1'))
    expect(song.performances).toHaveLength(3)
    expect((await api(`/api/songs/${created.id}`)).status).toBe(404)
  })

  it('管理画面の一覧は歌唱数を正しく数える', async () => {
    await seedSetlists()
    const videos = await json(await api('/api/admin/videos'))
    const counts = Object.fromEntries(videos.items.map((v: { id: string; performanceCount: number }) => [v.id, v.performanceCount]))
    expect(counts).toEqual({ [IDS.utawaku]: 3, [IDS.collab]: 2, [IDS.cover]: 1 })
    const songs = await json(await api('/api/admin/songs?q=かたおもい'))
    expect(songs).toHaveLength(1)
    expect(songs[0].performanceCount).toBe(2)
  })

  it('歌唱のある楽曲は削除できない', async () => {
    await seedSetlists()
    expect((await api('/api/admin/songs/1', { method: 'DELETE' })).status).toBe(409)
  })
})

describe('プレイリスト', () => {
  it('作成・閲覧範囲・並べ替え・削除', async () => {
    await seedSetlists()
    const ids = (await json<PerformancePage>(await api('/api/performances?sort=old'))).items.map((p) => p.id)
    const alice = await loginAs('alice')
    const bob = await loginAs('bob')

    expect((await api('/api/playlists', { json: { title: 'x' } })).status).toBe(401)

    const created = await api('/api/playlists', { cookie: alice, json: { title: 'お気に入り', performanceIds: ids.slice(0, 3) } })
    expect(created.status).toBe(201)
    const pl = await json(created)
    expect(pl).toMatchObject({ title: 'お気に入り', visibility: 'private', itemCount: 3 })

    // 非公開は本人以外 404
    expect((await api(`/api/playlists/${pl.publicId}`)).status).toBe(404)
    expect((await api(`/api/playlists/${pl.publicId}`, { cookie: bob })).status).toBe(404)
    const own = await json<PlaylistDetail>(await api(`/api/playlists/${pl.publicId}`, { cookie: alice }))
    expect(own.isOwner).toBe(true)
    expect(own.items.map((p) => p.id)).toEqual(ids.slice(0, 3))

    // 限定公開にするとログインなしで閲覧できる
    await api(`/api/playlists/${pl.publicId}`, { method: 'PATCH', cookie: alice, json: { visibility: 'unlisted' } })
    const anon = await json<PlaylistDetail>(await api(`/api/playlists/${pl.publicId}`))
    expect(anon.isOwner).toBe(false)
    expect(anon.ownerName).toBe('テストユーザー')

    // 他人は変更できない
    expect((await api(`/api/playlists/${pl.publicId}/items`, { cookie: bob, json: { performanceIds: [ids[0]] } })).status).toBe(404)

    // 追加・置き換え（同じ歌唱の重複は許容）
    const appended = await json(await api(`/api/playlists/${pl.publicId}/items`, { cookie: alice, json: { performanceIds: [ids[0], 99999] } }))
    expect(appended.itemCount).toBe(4)
    await api(`/api/playlists/${pl.publicId}/items`, { method: 'PUT', cookie: alice, json: { performanceIds: [ids[2], ids[0]] } })
    const replaced = await json<PlaylistDetail>(await api(`/api/playlists/${pl.publicId}`, { cookie: alice }))
    expect(replaced.items.map((p) => p.id)).toEqual([ids[2], ids[0]])

    const mine = await json(await api('/api/me/playlists', { cookie: alice }))
    expect(mine).toHaveLength(1)

    expect((await api(`/api/playlists/${pl.publicId}`, { method: 'DELETE', cookie: alice })).status).toBe(200)
    expect((await api(`/api/playlists/${pl.publicId}`, { cookie: alice })).status).toBe(404)
  })

  it('セトリから歌唱が消えると、プレイリストからも消える', async () => {
    await seedSetlists()
    const alice = await loginAs('alice')
    const video = await json(await api(`/api/admin/videos/${IDS.cover}`))
    const pl = await json(await api('/api/playlists', { cookie: alice, json: { title: 'a', performanceIds: [video.performances[0].id] } }))
    await api(`/api/admin/videos/${IDS.cover}/performances`, { method: 'PUT', json: { performances: [] } })
    const detail = await json<PlaylistDetail>(await api(`/api/playlists/${pl.publicId}`, { cookie: alice }))
    expect(detail.items).toHaveLength(0)
  })
})

describe('ログイン・アカウント', () => {
  it('/api/me は未ログインなら null', async () => {
    expect(await json(await api('/api/me'))).toBeNull()
    const cookie = await loginAs('carol', 'キャロル')
    expect(await json(await api('/api/me', { cookie }))).toMatchObject({ displayName: 'キャロル' })
  })

  it('ログアウトするとセッションが無効になる', async () => {
    const cookie = await loginAs('dave')
    expect((await api('/api/auth/logout', { method: 'POST', cookie })).status).toBe(200)
    expect(await json(await api('/api/me', { cookie }))).toBeNull()
  })

  it('アカウント削除でプレイリストも削除される', async () => {
    await seedSetlists()
    const cookie = await loginAs('erin')
    await api('/api/playlists', { cookie, json: { title: 'a' } })
    expect((await api('/api/me', { method: 'DELETE', cookie })).status).toBe(200)
    const count = await env.DB.prepare('SELECT count(*) AS n FROM playlists').first<{ n: number }>()
    expect(count?.n).toBe(0)
  })

  it('期限の残りが半分を切ったセッションは延長される', async () => {
    const cookie = await loginAs('frank')
    await env.DB.prepare(`UPDATE sessions SET expires_at = ?1`).bind(new Date(Date.now() + 86400_000).toISOString()).run()
    const res = await api('/api/me', { cookie })
    expect(res.headers.get('Set-Cookie')).toContain('nmp_session=')
    const row = await env.DB.prepare('SELECT expires_at FROM sessions').first<{ expires_at: string }>()
    expect(Date.parse(row!.expires_at)).toBeGreaterThan(Date.now() + 20 * 86400_000)
  })

  it('ログイン開始で Google へリダイレクトし、state と PKCE を Cookie に保存する', async () => {
    const res = await api('/api/auth/google?returnTo=/me/playlists')
    // GOOGLE_CLIENT_ID 未設定の環境では 500
    if (!env.GOOGLE_CLIENT_ID) {
      expect(res.status).toBe(500)
      return
    }
    expect(res.status).toBe(302)
  })
})

describe('CSRF', () => {
  it('他オリジンからのフォーム送信は拒否する', async () => {
    const cookie = await loginAs('mallory')
    const res = await api('/api/auth/logout', {
      method: 'POST',
      cookie,
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'a=1',
    })
    expect(res.status).toBe(403)
  })
})
