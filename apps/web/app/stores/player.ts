import type { Performance } from '@nico/shared/client'
import type { YTPlayer, YTPlayerEvent } from '~/types/youtube'
import { loadYouTubeApi } from '~/composables/useYouTubeApi'
import { fisherYates } from '~/utils/shuffle'
import { useToastStore } from './toast'

export type RepeatMode = 'off' | 'all' | 'one'

/** キューの1項目。同じ歌唱を複数回入れられるよう、項目ごとに key を持つ */
export interface QueueItem {
  key: string
  performance: Performance
}

const STORAGE_KEY = 'nmp:player:v1'
const TICK_MS = 250
/** 「前の曲」で曲の頭に戻るか前の曲へ移るかの境目（秒） */
const PREV_THRESHOLD_SEC = 3
/** 再生できないとき YouTube が返すエラーコード（100: 削除・非公開、101/150: 埋め込み無効、2: 不正な ID、5: HTML5 エラー） */
const SKIP_ERRORS = new Set([2, 5, 100, 101, 150])

const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const

function newKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
}

const toItem = (performance: Performance): QueueItem => ({ key: newKey(), performance })

export const usePlayerStore = defineStore('player', () => {
  // ---- 状態（10.1） ----
  const queue = ref<QueueItem[]>([])
  const originalQueue = ref<QueueItem[]>([])
  const currentIndex = ref(-1)
  const isPlaying = ref(false)
  const shuffle = ref(false)
  const repeat = ref<RepeatMode>('off')
  const volume = ref(80)
  const positionSec = ref(0)
  /** スマホで全画面のプレイヤーを開いているか */
  const expanded = ref(false)
  const failedKeys = ref<string[]>([])
  const playerReady = ref(false)

  const current = computed(() => queue.value[currentIndex.value] ?? null)
  const durationSec = computed(() => {
    const p = current.value?.performance
    return p ? p.endSec - p.startSec : 0
  })

  // ---- プレイヤー（リアクティブにしない） ----
  let player: YTPlayer | null = null
  let tickTimer: number | undefined
  let tickCount = 0
  /** loadVideoById の後、新しい動画が再生され始めるまで終了判定を止める */
  let awaitingStart = false
  /** 同じ項目で終了処理を二重に行わないための印 */
  let endedHandledFor: string | null = null
  /** プレイヤーの準備前に再生を求められたか */
  let pendingAutoplay = false

  const toast = () => useToastStore()

  function isPlayable(item: QueueItem | undefined): boolean {
    return !!item && item.performance.video.status === 'available' && !failedKeys.value.includes(item.key)
  }

  function findPlayable(from: number, dir: 1 | -1): number {
    for (let i = from; i >= 0 && i < queue.value.length; i += dir) {
      if (isPlayable(queue.value[i])) return i
    }
    return -1
  }

  // ---- 再生制御（10.2） ----

  function load(index: number, autoplay: boolean, offsetSec = 0) {
    const item = queue.value[index]
    if (!item) return
    currentIndex.value = index
    positionSec.value = offsetSec
    endedHandledFor = null
    isPlaying.value = autoplay
    if (!player || !playerReady.value) {
      pendingAutoplay = autoplay
      return
    }
    const { video, startSec, endSec } = item.performance
    const args = { videoId: video.id, startSeconds: startSec + offsetSec, endSeconds: endSec }
    awaitingStart = autoplay
    if (autoplay) player.loadVideoById(args)
    else player.cueVideoById(args)
  }

  function stop() {
    player?.pauseVideo()
    isPlaying.value = false
    awaitingStart = false
  }

  /** index 以降で最初に再生できる歌唱を再生する（再生できないものはスキップして通知） */
  function playFrom(index: number, dir: 1 | -1 = 1): boolean {
    const i = findPlayable(index, dir)
    if (i === -1) return false
    const skipped = Math.abs(i - index)
    if (skipped > 0) toast().push(`再生できない曲を ${skipped} 曲スキップしました`)
    load(i, true)
    return true
  }

  function wrapToStart(): boolean {
    if (shuffle.value && queue.value.length > 1) {
      // 全曲リピート中のシャッフルは、一周したら再シャッフルする（直前の曲が先頭に来ないようにする）
      const last = current.value
      let next = fisherYates(queue.value)
      if (last && next[0]?.key === last.key) next = [...next.slice(1), next[0]!]
      queue.value = next
    }
    return playFrom(0)
  }

  function next(auto = false) {
    if (queue.value.length === 0) return
    if (playFrom(currentIndex.value + 1)) return
    if (repeat.value === 'all') {
      if (!wrapToStart()) {
        stop()
        toast().push('再生できる曲がありません', 'error')
      }
      return
    }
    if (auto) {
      stop()
      if (findPlayable(0, 1) === -1) toast().push('再生できる曲がありません', 'error')
    } else {
      toast().push('キューの最後の曲です')
    }
  }

  function prev() {
    if (!current.value) return
    if (positionSec.value > PREV_THRESHOLD_SEC) {
      seek(0)
      return
    }
    if (playFrom(currentIndex.value - 1, -1)) return
    if (repeat.value === 'all' && playFrom(queue.value.length - 1, -1)) return
    seek(0)
  }

  function handleTrackEnd() {
    const item = current.value
    if (!item || endedHandledFor === item.key) return
    endedHandledFor = item.key
    if (repeat.value === 'one') {
      load(currentIndex.value, true)
      return
    }
    next(true)
  }

  function play() {
    if (!current.value) {
      if (queue.value.length > 0 && !playFrom(0)) toast().push('再生できる曲がありません', 'error')
      return
    }
    if (!isPlayable(current.value)) {
      next(true)
      return
    }
    if (!player || !playerReady.value) {
      pendingAutoplay = true
      isPlaying.value = true
      return
    }
    const state = player.getPlayerState()
    const loadedId = player.getVideoData()?.video_id
    if (state === STATE.ENDED || loadedId !== current.value.performance.video.id || state === STATE.UNSTARTED) {
      load(currentIndex.value, true, positionSec.value >= durationSec.value - 1 ? 0 : positionSec.value)
    } else {
      player.playVideo()
      isPlaying.value = true
    }
  }

  function pause() {
    player?.pauseVideo()
    isPlaying.value = false
    savePosition()
  }

  function toggle() {
    if (isPlaying.value) pause()
    else play()
  }

  /** 区間の先頭からの秒数でシークする（区間内のみ） */
  function seek(sec: number) {
    const item = current.value
    if (!item) return
    const clamped = Math.min(Math.max(0, sec), Math.max(0, durationSec.value - 1))
    positionSec.value = clamped
    endedHandledFor = null
    if (!player || !playerReady.value) return
    if (player.getPlayerState() === STATE.ENDED || player.getVideoData()?.video_id !== item.performance.video.id) {
      load(currentIndex.value, isPlaying.value, clamped)
      return
    }
    player.seekTo(item.performance.startSec + clamped, true)
  }

  function seekBy(delta: number) {
    seek(positionSec.value + delta)
  }

  function setVolume(v: number) {
    volume.value = Math.min(100, Math.max(0, Math.round(v)))
    if (player && playerReady.value) {
      player.setVolume(volume.value)
      if (volume.value > 0) player.unMute()
    }
  }

  // ---- シャッフル・リピート（F-03） ----

  function toggleShuffle() {
    const cur = current.value
    if (!shuffle.value) {
      originalQueue.value = queue.value.slice()
      const rest = fisherYates(queue.value.filter((i) => i.key !== cur?.key))
      queue.value = cur ? [cur, ...rest] : rest
      currentIndex.value = cur ? 0 : -1
      shuffle.value = true
    } else {
      const present = new Set(queue.value.map((i) => i.key))
      const restored = originalQueue.value.filter((i) => present.has(i.key))
      const restoredKeys = new Set(restored.map((i) => i.key))
      queue.value = [...restored, ...queue.value.filter((i) => !restoredKeys.has(i.key))]
      currentIndex.value = cur ? queue.value.findIndex((i) => i.key === cur.key) : -1
      originalQueue.value = []
      shuffle.value = false
    }
  }

  function cycleRepeat() {
    repeat.value = repeat.value === 'off' ? 'all' : repeat.value === 'all' ? 'one' : 'off'
  }

  // ---- キューの操作（F-02） ----

  /** キューを置き換えて再生する（「すべて再生」「プレイリストを再生」など） */
  function playList(list: Performance[], options: { startIndex?: number; shuffle?: boolean } = {}) {
    if (list.length === 0) {
      toast().push('再生できる曲がありません', 'error')
      return
    }
    const items = list.map(toItem)
    const start = Math.min(Math.max(options.startIndex ?? 0, 0), items.length - 1)
    failedKeys.value = []
    if (options.shuffle !== undefined) shuffle.value = options.shuffle
    if (shuffle.value) {
      originalQueue.value = items
      const first = options.shuffle ? undefined : items[start]
      const rest = fisherYates(items.filter((i) => i !== first))
      queue.value = first ? [first, ...rest] : rest
      if (!playFrom(0)) toast().push('再生できる曲がありません', 'error')
    } else {
      originalQueue.value = []
      queue.value = items
      if (!playFrom(start)) toast().push('再生できる曲がありません', 'error')
    }
  }

  function insertAfterCurrent(items: QueueItem[]) {
    const cur = current.value
    const at = currentIndex.value + 1
    queue.value = [...queue.value.slice(0, at), ...items, ...queue.value.slice(at)]
    if (shuffle.value) {
      const oi = cur ? originalQueue.value.findIndex((i) => i.key === cur.key) + 1 : originalQueue.value.length
      originalQueue.value = [...originalQueue.value.slice(0, oi), ...items, ...originalQueue.value.slice(oi)]
    }
  }

  /** 今すぐ再生（現在の曲の次に入れて再生する） */
  function playNow(p: Performance) {
    if (p.video.status !== 'available') {
      toast().push('この曲は再生できません', 'error')
      return
    }
    const item = toItem(p)
    insertAfterCurrent([item])
    load(currentIndex.value + 1, true)
  }

  /** 次に再生 */
  function playNext(list: Performance[]) {
    if (list.length === 0) return
    const wasEmpty = queue.value.length === 0
    insertAfterCurrent(list.map(toItem))
    if (wasEmpty) load(0, false)
    toast().push(list.length === 1 ? `「${list[0]!.song.title}」を次に再生します` : `${list.length} 曲を次に再生します`)
  }

  /** キューの最後に追加 */
  function enqueue(list: Performance[]) {
    if (list.length === 0) return
    const wasEmpty = queue.value.length === 0
    const items = list.map(toItem)
    queue.value = [...queue.value, ...items]
    if (shuffle.value) originalQueue.value = [...originalQueue.value, ...items]
    if (wasEmpty) load(0, false)
    toast().push(list.length === 1 ? `「${list[0]!.song.title}」をキューに追加しました` : `${list.length} 曲をキューに追加しました`)
  }

  function jumpTo(index: number) {
    if (!queue.value[index]) return
    if (!isPlayable(queue.value[index])) {
      toast().push('この曲は再生できません', 'error')
      return
    }
    load(index, true)
  }

  function removeAt(index: number) {
    const item = queue.value[index]
    if (!item) return
    const wasCurrent = index === currentIndex.value
    queue.value = queue.value.filter((_, i) => i !== index)
    originalQueue.value = originalQueue.value.filter((i) => i.key !== item.key)
    if (index < currentIndex.value) {
      currentIndex.value--
    } else if (wasCurrent) {
      if (queue.value.length === 0) {
        clear()
      } else if (isPlaying.value) {
        if (!playFrom(index)) {
          currentIndex.value = Math.min(index, queue.value.length - 1)
          stop()
        }
      } else {
        load(Math.min(index, queue.value.length - 1), false)
      }
    }
  }

  /** 並べ替え（ドラッグ・上下ボタン） */
  function move(from: number, to: number) {
    if (from === to || !queue.value[from] || to < 0 || to >= queue.value.length) return
    const cur = current.value
    const list = queue.value.slice()
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item!)
    queue.value = list
    if (cur) currentIndex.value = list.findIndex((i) => i.key === cur.key)
  }

  function clear() {
    player?.stopVideo()
    queue.value = []
    originalQueue.value = []
    currentIndex.value = -1
    positionSec.value = 0
    isPlaying.value = false
    awaitingStart = false
    failedKeys.value = []
  }

  // ---- YouTube プレイヤーとの接続 ----

  function onReady() {
    playerReady.value = true
    player?.setVolume(volume.value)
    if (current.value) {
      load(currentIndex.value, pendingAutoplay, positionSec.value)
    }
    pendingAutoplay = false
  }

  /**
   * 字幕をオフにする。YouTube のユーザー設定や動画の設定で字幕が自動表示されることがあるため、
   * 動画を読み込み直すたびに字幕モジュールを外す（非公式 API のため、無ければ何もしない）
   */
  function hideCaptions() {
    try {
      player?.unloadModule?.('captions')
      player?.unloadModule?.('cc')
    } catch {
      // 非公式 API の失敗は再生に影響させない
    }
  }

  function onStateChange(e: YTPlayerEvent<number>) {
    const state = e.data
    switch (state) {
      case STATE.PLAYING:
        hideCaptions()
        if (awaitingStart && player?.getVideoData()?.video_id === current.value?.performance.video.id) {
          awaitingStart = false
        }
        isPlaying.value = true
        break
      case STATE.PAUSED: {
        isPlaying.value = false
        // endSeconds に達して一時停止した場合も終了として扱う
        const p = current.value?.performance
        if (p && !awaitingStart && player && player.getCurrentTime() >= p.endSec - 0.5) handleTrackEnd()
        break
      }
      case STATE.ENDED:
        if (!awaitingStart) handleTrackEnd()
        break
      case STATE.CUED:
        isPlaying.value = false
        break
    }
  }

  function onError(e: YTPlayerEvent<number>) {
    const item = current.value
    if (!item) return
    if (!SKIP_ERRORS.has(e.data)) return
    awaitingStart = false
    if (!failedKeys.value.includes(item.key)) failedKeys.value = [...failedKeys.value, item.key]
    toast().push(`「${item.performance.song.title}」を再生できないためスキップしました`, 'error')
    if (queue.value.every((i) => !isPlayable(i))) {
      stop()
      toast().push('キューの曲がすべて再生できませんでした', 'error')
      return
    }
    endedHandledFor = null
    next(true)
  }

  /** 250ms ごとに再生位置を確認し、end_sec に達していたら次の曲へ進む（endSeconds の効き方にばらつきがあるため） */
  function tick() {
    const p = current.value?.performance
    if (!player || !playerReady.value || !p || awaitingStart) return
    if (player.getVideoData()?.video_id !== p.video.id) return
    const t = player.getCurrentTime()
    if (!Number.isFinite(t)) return
    if (isPlaying.value) {
      positionSec.value = Math.min(Math.max(0, t - p.startSec), p.endSec - p.startSec)
      if (t >= p.endSec - 0.25) handleTrackEnd()
      if (++tickCount % 8 === 0) savePosition()
    }
  }

  async function mount(el: HTMLElement) {
    restore()
    const YT = await loadYouTubeApi()
    player = new YT.Player(el, {
      width: '100%',
      height: '100%',
      host: 'https://www.youtube.com',
      // 操作はドック側の UI で行うため、YouTube 側のコントロール類は表示しない
      playerVars: {
        playsinline: 1,
        rel: 0,
        controls: 0, // コントロールバーを非表示
        disablekb: 1, // キーボード操作を無効化
        fs: 0, // 全画面ボタンを非表示
        iv_load_policy: 3, // アノテーションを非表示
        cc_load_policy: 0, // 字幕を既定で表示しない（ユーザー設定で出る場合は hideCaptions で消す）
        origin: window.location.origin,
      },
      events: { onReady, onStateChange, onError },
    })
    window.clearInterval(tickTimer)
    tickTimer = window.setInterval(tick, TICK_MS)
    window.addEventListener('pagehide', savePosition)
  }

  function unmount() {
    window.clearInterval(tickTimer)
    window.removeEventListener('pagehide', savePosition)
    savePosition()
    player?.destroy()
    player = null
    playerReady.value = false
  }

  // ---- 保存と復元（localStorage） ----

  interface Saved {
    v: 1
    queue: QueueItem[]
    originalQueue: QueueItem[]
    currentIndex: number
    shuffle: boolean
    repeat: RepeatMode
    volume: number
    positionSec: number
  }

  function persist() {
    if (!import.meta.client) return
    const data: Saved = {
      v: 1,
      queue: queue.value,
      originalQueue: originalQueue.value,
      currentIndex: currentIndex.value,
      shuffle: shuffle.value,
      repeat: repeat.value,
      volume: volume.value,
      positionSec: Math.floor(positionSec.value),
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      // 容量超過などは無視する
    }
  }

  function savePosition() {
    persist()
  }

  let restored = false
  /** リロード後にキュー・再生位置・音量を復元する（自動再生はしない） */
  function restore() {
    if (restored || !import.meta.client) return
    restored = true
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const data = JSON.parse(raw) as Partial<Saved>
      if (data.v !== 1 || !Array.isArray(data.queue)) return
      const valid = (i: QueueItem) => typeof i?.key === 'string' && typeof i?.performance?.video?.id === 'string'
      queue.value = data.queue.filter(valid)
      originalQueue.value = Array.isArray(data.originalQueue) ? data.originalQueue.filter(valid) : []
      currentIndex.value =
        typeof data.currentIndex === 'number' && data.currentIndex < queue.value.length ? data.currentIndex : queue.value.length ? 0 : -1
      shuffle.value = data.shuffle === true
      repeat.value = data.repeat === 'all' || data.repeat === 'one' ? data.repeat : 'off'
      volume.value = typeof data.volume === 'number' ? data.volume : 80
      positionSec.value = typeof data.positionSec === 'number' ? data.positionSec : 0
    } catch {
      // 壊れたデータは無視する
    }
  }

  if (import.meta.client) {
    let timer: number | undefined
    watch([queue, originalQueue, currentIndex, shuffle, repeat, volume], () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(persist, 300)
    })
  }

  return {
    queue,
    originalQueue,
    currentIndex,
    isPlaying,
    shuffle,
    repeat,
    volume,
    positionSec,
    expanded,
    failedKeys,
    playerReady,
    current,
    durationSec,
    isPlayable,
    play,
    pause,
    toggle,
    next,
    prev,
    seek,
    seekBy,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    playList,
    playNow,
    playNext,
    enqueue,
    jumpTo,
    removeAt,
    move,
    clear,
    mount,
    unmount,
  }
})
