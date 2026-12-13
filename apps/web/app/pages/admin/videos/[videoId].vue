<script setup lang="ts">
import {
  VIDEO_KIND_LABELS,
  VIDEO_STATUS_LABELS,
  formatTime,
  parseTime,
  type Performance,
  type Singer,
  type Video,
  type VideoKind,
} from '@nico/shared/client'
import type { YTPlayer } from '~/types/youtube'
import { loadYouTubeApi } from '~/composables/useYouTubeApi'
import { errorMessage, unwrap } from '~/utils/api'

definePageMeta({ layout: 'admin' })

const route = useRoute()
const videoId = String(route.params.videoId)
const { $api } = useNuxtApp()
const toast = useToastStore()

const video = ref<Video | null>(null)
const singers = ref<Singer[]>([])
const main = computed(() => singers.value.find((s) => s.isMain) ?? null)
const loadError = ref<string | null>(null)

useSeoMeta({ title: () => `セトリ編集: ${video.value?.title ?? videoId}` })

// ---- セトリの行 ----
interface Row {
  uid: string
  id?: number
  songId?: number
  title: string
  artist: string
  start: string
  end: string
  singerIds: number[]
  note: string
}
let uidSeq = 0
const uid = () => `r${++uidSeq}`
const rows = ref<Row[]>([])
const dirty = ref(false)
watch(rows, () => (dirty.value = true), { deep: true })

function toRow(p: Performance): Row {
  return {
    uid: uid(),
    id: p.id,
    songId: p.song.id,
    title: p.song.title,
    artist: p.song.artist,
    start: formatTime(p.startSec),
    end: formatTime(p.endSec),
    singerIds: p.singers.map((s) => s.id),
    note: p.note ?? '',
  }
}

function defaultSingerIds(): number[] {
  const ids = main.value ? [main.value.id] : []
  const owner = video.value?.ownerSingerId
  if (owner && !ids.includes(owner)) ids.push(owner)
  return ids
}

/** 行を追加する。開始秒には前の行の終了秒を初期値として入れる */
function addRow(after?: number) {
  const index = after ?? rows.value.length - 1
  const prev = rows.value[index]
  const row: Row = {
    uid: uid(),
    title: '',
    artist: '',
    start: prev?.end ?? '0:00',
    end: '',
    singerIds: prev ? [...prev.singerIds] : defaultSingerIds(),
    note: '',
  }
  rows.value.splice(index + 1, 0, row)
}

function removeRow(i: number) {
  rows.value.splice(i, 1)
}
function moveRow(i: number, to: number) {
  if (to < 0 || to >= rows.value.length) return
  const [r] = rows.value.splice(i, 1)
  rows.value.splice(to, 0, r!)
}
function sortByStart() {
  rows.value.sort((a, b) => (parseTime(a.start) ?? 0) - (parseTime(b.start) ?? 0))
}

function toggleSinger(row: Row, id: number) {
  row.singerIds = row.singerIds.includes(id) ? row.singerIds.filter((s) => s !== id) : [...row.singerIds, id]
}

function normalizeTime(row: Row, field: 'start' | 'end') {
  const sec = parseTime(row[field])
  if (sec !== null) row[field] = formatTime(sec)
}

// ---- 入力チェック ----
const parsed = computed(() =>
  rows.value.map((r) => ({ start: parseTime(r.start), end: parseTime(r.end) })),
)

function rowErrors(i: number): string[] {
  const r = rows.value[i]!
  const { start, end } = parsed.value[i]!
  const errors: string[] = []
  if (!r.title.trim()) errors.push('曲名を入力してください')
  if (start === null) errors.push('開始の形式が不正です')
  if (end === null) errors.push('終了の形式が不正です')
  if (start !== null && end !== null && start >= end) errors.push('開始は終了より前にしてください')
  if (end !== null && video.value && video.value.durationSec > 0 && end > video.value.durationSec) {
    errors.push(`終了が動画の長さ（${formatTime(video.value.durationSec)}）を超えています`)
  }
  if (main.value && !r.singerIds.includes(main.value.id)) errors.push(`歌唱者に${main.value.name}を含めてください`)
  const dup = parsed.value.findIndex((p, j) => j !== i && p.start !== null && p.start === start)
  if (dup !== -1) errors.push(`${dup + 1} 行目と開始が同じです`)
  return errors
}
const allErrors = computed(() => rows.value.map((_, i) => rowErrors(i)))
const hasErrors = computed(() => allErrors.value.some((e) => e.length > 0))

/** 同じ動画内で区間が重なる行（警告。保存は許容する） */
const overlapping = computed(() => {
  const set = new Set<number>()
  const order = parsed.value
    .map((p, i) => ({ ...p, i }))
    .filter((p) => p.start !== null && p.end !== null)
    .sort((a, b) => a.start! - b.start!)
  for (let k = 1; k < order.length; k++) {
    if (order[k]!.start! < order[k - 1]!.end!) {
      set.add(order[k]!.i)
      set.add(order[k - 1]!.i)
    }
  }
  return set
})

// ---- 楽曲の候補 ----
const suggestFor = ref<string | null>(null)
const suggestions = ref<Array<{ id: number; title: string; artist: string }>>([])
let suggestTimer: number | undefined

function onTitleInput(row: Row) {
  row.songId = undefined
  suggestFor.value = row.uid
  window.clearTimeout(suggestTimer)
  const q = row.title.trim()
  if (!q) {
    suggestions.value = []
    return
  }
  suggestTimer = window.setTimeout(async () => {
    try {
      const res = await unwrap($api.api.admin.songs.$get({ query: { q, limit: '8' } }))
      if (suggestFor.value === row.uid) suggestions.value = res
    } catch {
      suggestions.value = []
    }
  }, 200)
}
function pickSong(row: Row, s: { id: number; title: string; artist: string }) {
  row.songId = s.id
  row.title = s.title
  row.artist = s.artist
  suggestFor.value = null
}
function closeSuggest() {
  window.setTimeout(() => (suggestFor.value = null), 150)
}

// ---- 保存 ----
const saving = ref(false)
async function save() {
  if (hasErrors.value) {
    toast.push('入力にエラーがあります', 'error')
    return
  }
  saving.value = true
  try {
    const res = await unwrap(
      $api.api.admin.videos[':videoId'].performances.$put({
        param: { videoId },
        json: {
          performances: rows.value.map((r, i) => ({
            id: r.id,
            ...(r.songId ? { songId: r.songId } : { song: { title: r.title.trim(), artist: r.artist.trim() } }),
            startSec: parsed.value[i]!.start!,
            endSec: parsed.value[i]!.end!,
            singerIds: r.singerIds,
            note: r.note.trim() || null,
          })),
        },
      }),
    )
    rows.value = res.performances.map(toRow)
    await nextTick()
    dirty.value = false
    toast.push(
      res.overlaps.length ? `保存しました（区間の重なりが ${res.overlaps.length} か所あります）` : 'セトリを保存しました',
      'success',
    )
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    saving.value = false
  }
}

// ---- 動画の情報 ----
const meta = reactive({ kind: 'utawaku' as VideoKind, ownerSingerId: null as number | null })
async function saveMeta(refresh = false) {
  try {
    video.value = await unwrap(
      $api.api.admin.videos[':videoId'].$patch({
        param: { videoId },
        json: refresh ? { refresh: true } : { kind: meta.kind, ownerSingerId: meta.ownerSingerId },
      }),
    )
    toast.push(refresh ? 'YouTube から情報を取得し直しました' : '保存しました', 'success')
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
async function deleteVideo() {
  if (!window.confirm('この動画とセトリを削除しますか？プレイリストからも消えます。')) return
  try {
    await unwrap($api.api.admin.videos[':videoId'].$delete({ param: { videoId } }))
    toast.push('削除しました', 'success')
    await navigateTo('/admin/videos')
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

// ---- 歌唱者をその場で登録 ----
const newSinger = reactive({ open: false, name: '', slug: '' })
async function createSinger() {
  try {
    const s = await unwrap(
      $api.api.admin.singers.$post({ json: { name: newSinger.name.trim(), slug: newSinger.slug.trim(), sortOrder: singers.value.length } }),
    )
    singers.value = [...singers.value, s]
    Object.assign(newSinger, { open: false, name: '', slug: '' })
    toast.push(`「${s.name}」を登録しました`, 'success')
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

// ---- プレビュー用プレイヤー ----
const host = ref<HTMLElement | null>(null)
const now = ref(0)
let yt: YTPlayer | null = null
let timer: number | undefined

async function setupPlayer() {
  const YT = await loadYouTubeApi()
  const el = document.createElement('div')
  host.value?.appendChild(el)
  yt = new YT.Player(el, { width: '100%', height: '100%', videoId, playerVars: { playsinline: 1, rel: 0 } })
  timer = window.setInterval(() => {
    const t = yt?.getCurrentTime?.()
    if (typeof t === 'number' && Number.isFinite(t)) now.value = t
  }, 250)
}
function previewAt(sec: number | null) {
  if (sec === null || !yt) return
  yt.seekTo(sec, true)
  yt.playVideo()
}
function setFromNow(row: Row, field: 'start' | 'end') {
  row[field] = formatTime(Math.floor(now.value))
}
function nudge(row: Row, field: 'start' | 'end', delta: number) {
  const sec = parseTime(row[field])
  if (sec === null) return
  row[field] = formatTime(Math.max(0, sec + delta))
}

onMounted(async () => {
  try {
    const [v, s] = await Promise.all([
      unwrap($api.api.admin.videos[':videoId'].$get({ param: { videoId } })),
      unwrap($api.api.admin.singers.$get()),
    ])
    singers.value = s
    const { performances, ...rest } = v
    video.value = rest
    meta.kind = rest.kind
    meta.ownerSingerId = rest.ownerSingerId
    rows.value = performances.map(toRow)
    await nextTick()
    dirty.value = false
  } catch (err) {
    loadError.value = errorMessage(err)
    return
  }
  await setupPlayer()
})

onBeforeUnmount(() => {
  window.clearInterval(timer)
  yt?.destroy()
})

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
onBeforeRouteLeave(() => (dirty.value ? window.confirm('保存していない変更があります。移動しますか？') : true))
</script>

<template>
  <div class="stack">
    <p><NuxtLink to="/admin/videos">← 動画一覧</NuxtLink></p>
    <p v-if="loadError" class="card error">{{ loadError }}</p>

    <template v-if="video">
      <div class="top">
        <div class="preview">
          <div ref="host" class="preview-host" />
          <p class="now">
            現在位置 <strong>{{ formatTime(now) }}</strong> <span class="muted">（{{ Math.floor(now) }} 秒）</span>
          </p>
        </div>
        <div class="card stack meta">
          <div>
            <h1 class="vtitle">{{ video.title }}</h1>
            <p class="muted small">
              {{ video.channelTitle }}（{{ video.isOwnChannel ? '本人チャンネル' : '他チャンネル' }}）・
              {{ new Date(video.publishedAt).toLocaleDateString('ja-JP') }}・長さ {{ formatTime(video.durationSec) }}
            </p>
            <p class="row">
              <span class="badge" :class="{ 'badge-danger': video.status !== 'available' }">{{ VIDEO_STATUS_LABELS[video.status] }}</span>
              <NuxtLink :to="`/videos/${video.id}`" class="small">公開ページ</NuxtLink>
              <a :href="`https://www.youtube.com/watch?v=${video.id}`" target="_blank" rel="noopener" class="small">YouTube</a>
            </p>
          </div>
          <div class="grid-form">
            <label class="field">
              <span>種別</span>
              <select v-model="meta.kind" class="select">
                <option v-for="(label, key) in VIDEO_KIND_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
            </label>
            <label class="field">
              <span>チャンネルの持ち主</span>
              <select v-model="meta.ownerSingerId" class="select">
                <option :value="null">（未登録の配信者）</option>
                <option v-for="s in singers" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </label>
          </div>
          <div class="row">
            <button class="btn btn-sm" type="button" @click="saveMeta(false)">動画の情報を保存</button>
            <button class="btn btn-sm" type="button" @click="saveMeta(true)">YouTube から再取得</button>
            <button class="btn btn-sm btn-danger" type="button" @click="deleteVideo">動画を削除</button>
          </div>
        </div>
      </div>

      <section class="card stack">
        <div class="section-head">
          <h2>セトリ <span class="muted">{{ rows.length }} 曲</span></h2>
          <div class="row">
            <button class="btn btn-sm" type="button" @click="sortByStart">開始順に並べ替え</button>
            <button class="btn btn-sm" type="button" @click="newSinger.open = !newSinger.open">歌唱者を新規登録</button>
          </div>
        </div>
        <p class="muted small">
          時刻は <code>1:02:34</code> / <code>62:34</code> / <code>3754</code>（秒）のどの形式でも入力できます。
          曲名を入力すると登録済みの楽曲を候補に出します。候補にない曲は保存時に新しい楽曲として登録します。
        </p>

        <form v-if="newSinger.open" class="row new-singer" @submit.prevent="createSinger">
          <input v-model="newSinger.name" class="input" placeholder="名前" required aria-label="新しい歌唱者の名前" />
          <input v-model="newSinger.slug" class="input" placeholder="スラッグ（半角英小文字）" required pattern="[a-z0-9][a-z0-9-]*" aria-label="スラッグ" />
          <button class="btn btn-sm btn-primary" type="submit">登録</button>
        </form>

        <ol class="rows">
          <li
            v-for="(r, i) in rows"
            :key="r.uid"
            class="srow"
            :class="{ 'has-error': allErrors[i]!.length, 'is-overlap': overlapping.has(i) }"
          >
            <div class="srow-no">{{ i + 1 }}</div>
            <div class="srow-body">
              <div class="srow-line">
                <div class="song-field">
                  <input
                    v-model="r.title"
                    class="input"
                    placeholder="曲名"
                    aria-label="曲名"
                    autocomplete="off"
                    @input="onTitleInput(r)"
                    @focus="suggestFor = null"
                    @blur="closeSuggest"
                  />
                  <ul v-if="suggestFor === r.uid && suggestions.length" class="suggest" role="listbox">
                    <li v-for="s in suggestions" :key="s.id">
                      <button type="button" @mousedown.prevent="pickSong(r, s)">
                        {{ s.title }} <span class="muted">{{ s.artist }}</span>
                      </button>
                    </li>
                  </ul>
                </div>
                <input v-model="r.artist" class="input" placeholder="原曲アーティスト" aria-label="原曲アーティスト" @input="r.songId = undefined" />
                <span v-if="r.songId" class="badge" title="登録済みの楽曲">既存 #{{ r.songId }}</span>
                <span v-else-if="r.title" class="badge badge-accent">新規</span>
              </div>

              <div class="srow-line">
                <div class="time-field">
                  <label class="muted small">開始</label>
                  <input v-model="r.start" class="input time" aria-label="開始" @blur="normalizeTime(r, 'start')" />
                  <button class="btn btn-sm" type="button" title="現在位置を開始にする" @click="setFromNow(r, 'start')">現在位置</button>
                  <button class="icon-btn icon-btn-sm" type="button" aria-label="開始を1秒戻す" @click="nudge(r, 'start', -1)">−</button>
                  <button class="icon-btn icon-btn-sm" type="button" aria-label="開始を1秒進める" @click="nudge(r, 'start', 1)">＋</button>
                  <button class="icon-btn icon-btn-sm" type="button" aria-label="開始位置から再生" @click="previewAt(parsed[i]!.start)">
                    <AppIcon name="play" :size="16" />
                  </button>
                </div>
                <div class="time-field">
                  <label class="muted small">終了</label>
                  <input v-model="r.end" class="input time" aria-label="終了" @blur="normalizeTime(r, 'end')" />
                  <button class="btn btn-sm" type="button" title="現在位置を終了にする" @click="setFromNow(r, 'end')">現在位置</button>
                  <button class="icon-btn icon-btn-sm" type="button" aria-label="終了を1秒戻す" @click="nudge(r, 'end', -1)">−</button>
                  <button class="icon-btn icon-btn-sm" type="button" aria-label="終了を1秒進める" @click="nudge(r, 'end', 1)">＋</button>
                  <button
                    class="icon-btn icon-btn-sm"
                    type="button"
                    aria-label="終了の5秒前から再生"
                    @click="previewAt(parsed[i]!.end === null ? null : Math.max(0, parsed[i]!.end! - 5))"
                  >
                    <AppIcon name="play" :size="16" />
                  </button>
                </div>
              </div>

              <div class="srow-line">
                <div class="singers" role="group" aria-label="歌唱者">
                  <button
                    v-for="s in singers"
                    :key="s.id"
                    type="button"
                    class="schip"
                    :aria-pressed="r.singerIds.includes(s.id)"
                    @click="toggleSinger(r, s.id)"
                  >
                    {{ s.name }}
                  </button>
                </div>
                <input v-model="r.note" class="input note" placeholder="メモ（例: アカペラ、2番まで）" aria-label="メモ" maxlength="200" />
              </div>

              <ul v-if="allErrors[i]!.length || overlapping.has(i)" class="msgs">
                <li v-for="e in allErrors[i]" :key="e" class="err">{{ e }}</li>
                <li v-if="overlapping.has(i)" class="warn">ほかの行と区間が重なっています（保存はできます）</li>
              </ul>
            </div>
            <div class="srow-actions">
              <button class="icon-btn icon-btn-sm" type="button" aria-label="上へ" :disabled="i === 0" @click="moveRow(i, i - 1)">
                <AppIcon name="up" :size="16" />
              </button>
              <button class="icon-btn icon-btn-sm" type="button" aria-label="下へ" :disabled="i === rows.length - 1" @click="moveRow(i, i + 1)">
                <AppIcon name="down" :size="16" />
              </button>
              <button class="icon-btn icon-btn-sm" type="button" aria-label="この下に行を追加" @click="addRow(i)">
                <AppIcon name="add" :size="16" />
              </button>
              <button class="icon-btn icon-btn-sm" type="button" aria-label="行を削除" @click="removeRow(i)">
                <AppIcon name="trash" :size="16" />
              </button>
            </div>
          </li>
        </ol>

        <div class="row footer">
          <button class="btn" type="button" @click="addRow()"><AppIcon name="add" :size="18" />行を追加</button>
          <span class="spacer" />
          <span v-if="dirty" class="muted small">未保存の変更があります</span>
          <button class="btn btn-primary" type="button" :disabled="saving || hasErrors" @click="save">
            {{ saving ? '保存中…' : 'セトリを保存' }}
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.top {
  display: grid;
  grid-template-columns: minmax(320px, 480px) 1fr;
  gap: 16px;
  align-items: start;
}
.preview-host {
  aspect-ratio: 16 / 9;
  background: #000;
  border-radius: 8px;
  overflow: hidden;
}
.preview-host :deep(iframe) {
  width: 100%;
  height: 100%;
  border: 0;
  display: block;
}
.now {
  margin: 6px 0 0;
  font-variant-numeric: tabular-nums;
}
.vtitle {
  font-size: 1.1rem;
  margin: 0 0 4px;
}
.small {
  font-size: 0.8rem;
  margin: 0;
}
.error {
  color: var(--danger);
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.srow {
  display: flex;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
}
.srow.is-overlap {
  border-color: var(--warn-border);
}
.srow.has-error {
  border-color: var(--danger);
}
.srow-no {
  width: 2em;
  text-align: right;
  font-weight: 700;
  color: var(--muted);
  padding-top: 8px;
}
.srow-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.srow-line {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.srow-line > .input {
  flex: 1;
  min-width: 160px;
}
.song-field {
  position: relative;
  flex: 2;
  min-width: 200px;
}
.suggest {
  position: absolute;
  z-index: 10;
  left: 0;
  right: 0;
  top: 100%;
  margin: 2px 0 0;
  padding: 4px;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
}
.suggest button {
  width: 100%;
  padding: 6px 8px;
  border: 0;
  background: transparent;
  text-align: left;
  font: inherit;
  cursor: pointer;
  border-radius: 6px;
}
.suggest button:hover {
  background: var(--surface-2);
}
.time-field {
  display: flex;
  align-items: center;
  gap: 4px;
}
.time {
  width: 96px;
  font-variant-numeric: tabular-nums;
}
.singers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.schip {
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
}
.schip[aria-pressed='true'] {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}
.note {
  min-width: 200px;
}
.msgs {
  margin: 0;
  padding-left: 1.2em;
  font-size: 0.8rem;
}
.err {
  color: var(--danger);
}
.warn {
  color: var(--warn);
}
.srow-actions {
  display: flex;
  flex-direction: column;
}
.footer {
  position: sticky;
  bottom: 0;
  padding: 10px 0 0;
  background: var(--surface);
}
.spacer {
  flex: 1;
}
.new-singer .input {
  width: auto;
}
@media (max-width: 900px) {
  .top {
    grid-template-columns: 1fr;
  }
}
</style>
