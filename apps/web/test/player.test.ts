import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Performance } from '@nico/shared/client'
import { usePlayerStore } from '~/stores/player'

// ---- 偽の YouTube プレイヤー ----
type Events = { onReady?: () => void; onStateChange?: (e: { data: number }) => void; onError?: (e: { data: number }) => void }

class FakePlayer {
  static last: FakePlayer
  events: Events
  videoId = ''
  time = 0
  state = -1
  loads: Array<{ videoId: string; startSeconds?: number; endSeconds?: number }> = []
  constructor(_el: unknown, opts: { events?: Events }) {
    this.events = opts.events ?? {}
    FakePlayer.last = this
    queueMicrotask(() => this.events.onReady?.())
  }
  loadVideoById(a: { videoId: string; startSeconds?: number; endSeconds?: number }) {
    this.loads.push(a)
    this.videoId = a.videoId
    this.state = 3
  }
  cueVideoById(a: { videoId: string; startSeconds?: number }) {
    this.videoId = a.videoId
    this.time = a.startSeconds ?? 0
    this.state = 5
  }
  playVideo() {
    this.state = 1
  }
  pauseVideo() {
    this.state = 2
  }
  stopVideo() {
    this.state = 5
  }
  seekTo(t: number) {
    this.time = t
  }
  getCurrentTime() {
    return this.time
  }
  getPlayerState() {
    return this.state
  }
  getVideoData() {
    return { video_id: this.videoId }
  }
  setVolume() {}
  unMute() {}
  destroy() {}

  /** 読み込んだ動画が再生され始めた（PLAYING） */
  started() {
    const last = this.loads.at(-1)
    this.time = last?.startSeconds ?? 0
    this.state = 1
    this.events.onStateChange?.({ data: 1 })
  }
  ended() {
    this.state = 0
    this.events.onStateChange?.({ data: 0 })
  }
  error(code: number) {
    this.events.onError?.({ data: code })
  }
}

let seq = 0
function perf(title: string, opts: Partial<{ videoId: string; start: number; end: number; status: Performance['video']['status'] }> = {}): Performance {
  const id = ++seq
  return {
    id,
    startSec: opts.start ?? 100,
    endSec: opts.end ?? 200,
    note: null,
    song: { id, title, artist: '' },
    singers: [{ id: 1, slug: 'niko', name: '判決にこ', isMain: true, themeColor: null }],
    video: {
      id: opts.videoId ?? `vid${String(id).padStart(8, '0')}`,
      kind: 'utawaku',
      title: 'v',
      channelTitle: '',
      isOwnChannel: true,
      thumbnailUrl: null,
      status: opts.status ?? 'available',
      publishedAt: '2026-01-01T00:00:00.000Z',
    },
  }
}

async function setup() {
  const store = usePlayerStore()
  await store.mount({} as HTMLElement)
  await Promise.resolve()
  return { store, yt: FakePlayer.last }
}

const titles = (s: ReturnType<typeof usePlayerStore>) => s.queue.map((i) => i.performance.song.title)
const currentTitle = (s: ReturnType<typeof usePlayerStore>) => s.current?.performance.song.title

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  ;(globalThis as unknown as { YT: unknown }).YT = { Player: FakePlayer }
})
afterEach(() => {
  vi.useRealTimers()
})

describe('プレイヤー: 再生制御', () => {
  it('歌唱の区間を loadVideoById に渡し、ENDED で次の曲へ進む', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A', { start: 10, end: 20 }), perf('B')])
    expect(yt.loads[0]).toMatchObject({ startSeconds: 10, endSeconds: 20 })
    yt.started()
    yt.ended()
    expect(currentTitle(store)).toBe('B')
  })

  it('250ms ごとの確認で end_sec に達したら次の曲へ進む（ENDED が来なくても）', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A', { start: 10, end: 20 }), perf('B')])
    yt.started()
    yt.time = 15
    vi.advanceTimersByTime(250)
    expect(store.positionSec).toBe(5)
    yt.time = 19.9
    vi.advanceTimersByTime(250)
    expect(currentTitle(store)).toBe('B')
    // 二重に進まない
    yt.ended()
    expect(currentTitle(store)).toBe('B')
  })

  it('読み込み直後（PLAYING 前）は前の動画の再生位置で誤って進まない', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A', { videoId: 'same0000000', start: 0, end: 50 }), perf('B'), perf('C')])
    yt.started()
    yt.time = 49.9
    vi.advanceTimersByTime(250) // A → B
    expect(currentTitle(store)).toBe('B')
    vi.advanceTimersByTime(1000) // B はまだ PLAYING になっていない
    expect(currentTitle(store)).toBe('B')
  })

  it('最後の曲が終わると停止する（リピートなし）', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A'), perf('B')])
    yt.started()
    yt.ended()
    yt.started()
    yt.ended()
    expect(currentTitle(store)).toBe('B')
    expect(store.isPlaying).toBe(false)
  })

  it('再生できない（status が available でない）歌唱はスキップする', async () => {
    const { store } = await setup()
    store.playList([perf('A', { status: 'unavailable' }), perf('B')])
    expect(currentTitle(store)).toBe('B')
  })

  it('エラー 101/150 はスキップし、全曲エラーなら停止する', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A'), perf('B')])
    yt.error(150)
    expect(currentTitle(store)).toBe('B')
    yt.error(101)
    expect(store.isPlaying).toBe(false)
    expect(store.failedKeys).toHaveLength(2)
  })

  it('「前の曲」: 3 秒を過ぎていれば頭に戻り、3 秒以内なら前の曲へ', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A', { start: 10, end: 100 }), perf('B', { start: 10, end: 100 })], { startIndex: 1 })
    yt.started()
    yt.time = 20
    vi.advanceTimersByTime(250)
    store.prev()
    expect(currentTitle(store)).toBe('B')
    expect(yt.time).toBe(10)
    store.positionSec = 2
    store.prev()
    expect(currentTitle(store)).toBe('A')
  })

  it('シークは区間内に制限される', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A', { start: 100, end: 200 })])
    yt.started()
    store.seek(500)
    expect(yt.time).toBe(199)
    store.seek(-5)
    expect(yt.time).toBe(100)
  })
})

describe('プレイヤー: シャッフル・リピート', () => {
  it('シャッフル ON で現在の曲が先頭に固定され、OFF で元の順序と位置に戻る', async () => {
    const { store } = await setup()
    const list = 'ABCDEFGHIJ'.split('').map((t) => perf(t))
    store.playList(list, { startIndex: 3 })
    store.toggleShuffle()
    expect(store.currentIndex).toBe(0)
    expect(currentTitle(store)).toBe('D')
    expect(new Set(titles(store))).toEqual(new Set('ABCDEFGHIJ'.split('')))
    store.next()
    const now = currentTitle(store)
    store.toggleShuffle()
    expect(titles(store)).toEqual('ABCDEFGHIJ'.split(''))
    expect(currentTitle(store)).toBe(now)
  })

  it('リピートは なし → 全曲 → 1曲 → なし の順に切り替わる', async () => {
    const { store } = await setup()
    expect(store.repeat).toBe('off')
    store.cycleRepeat()
    expect(store.repeat).toBe('all')
    store.cycleRepeat()
    expect(store.repeat).toBe('one')
    store.cycleRepeat()
    expect(store.repeat).toBe('off')
  })

  it('1曲リピートは同じ歌唱を区間の先頭から再生し直す', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A', { start: 30, end: 60 }), perf('B')])
    store.repeat = 'one'
    yt.started()
    yt.ended()
    expect(currentTitle(store)).toBe('A')
    expect(yt.loads).toHaveLength(2)
    expect(yt.loads[1]).toMatchObject({ startSeconds: 30 })
  })

  it('全曲リピートは最後の次に先頭へ戻り、シャッフル中は再シャッフルする', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A'), perf('B')])
    store.repeat = 'all'
    yt.started()
    yt.ended()
    yt.started()
    yt.ended()
    expect(currentTitle(store)).toBe('A')

    const list = 'ABCDEFGH'.split('').map((t) => perf(t))
    store.playList(list, { shuffle: true })
    const last = titles(store).at(-1)
    for (let i = 0; i < list.length; i++) {
      yt.started()
      yt.ended()
    }
    expect(store.currentIndex).toBe(0)
    expect(currentTitle(store)).not.toBe(last)
    expect(new Set(titles(store)).size).toBe(8)
  })
})

describe('プレイヤー: キューの操作', () => {
  it('次に再生・最後に追加・並べ替え・削除', async () => {
    const { store, yt } = await setup()
    store.playList([perf('A'), perf('B')])
    store.playNext([perf('X')])
    store.enqueue([perf('Z')])
    expect(titles(store)).toEqual(['A', 'X', 'B', 'Z'])
    store.move(3, 0)
    expect(titles(store)).toEqual(['Z', 'A', 'X', 'B'])
    expect(currentTitle(store)).toBe('A')
    yt.started()
    // 再生中の曲を削除すると次の曲を再生する
    store.removeAt(1)
    expect(currentTitle(store)).toBe('X')
    store.clear()
    expect(store.queue).toHaveLength(0)
    expect(store.current).toBeNull()
  })

  it('シャッフル中に追加した曲は、シャッフルを OFF にしても残る', async () => {
    const { store } = await setup()
    store.playList([perf('A'), perf('B'), perf('C')])
    store.toggleShuffle()
    store.enqueue([perf('Z')])
    store.playNext([perf('N')])
    store.toggleShuffle()
    expect(titles(store)).toEqual(['A', 'N', 'B', 'C', 'Z'])
  })
})
