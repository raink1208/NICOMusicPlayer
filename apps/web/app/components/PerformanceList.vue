<script setup lang="ts">
import { formatTime, VIDEO_KIND_LABELS, type Performance } from '@nico/shared/client'

const props = withDefaults(
  defineProps<{
    items: Performance[]
    /** 動画ページのセトリ表示（動画名を省き、開始時刻を強調する） */
    setlist?: boolean
    /** 番号を表示する */
    numbered?: boolean
  }>(),
  { setlist: false, numbered: false },
)

const player = usePlayerStore()
const dialog = usePlaylistDialogStore()

function thumb(p: Performance) {
  return p.video.thumbnailUrl ?? `https://i.ytimg.com/vi/${p.video.id}/mqdefault.jpg`
}
const isCurrent = (p: Performance) => player.current?.performance.id === p.id
const playable = (p: Performance) => p.video.status === 'available'

// ---- タッチ端末用の「⋯」メニュー ----
const menuFor = ref<number | null>(null)
const menuUp = ref(false)
const listEl = ref<HTMLElement | null>(null)

function toggleMenu(index: number, e: MouseEvent) {
  if (menuFor.value === index) {
    menuFor.value = null
    return
  }
  // 画面下端に近いときは上向きに開く
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  menuUp.value = rect.bottom > window.innerHeight - 200
  menuFor.value = index
  nextTick(() => listEl.value?.querySelector<HTMLElement>('.perf-menu [role="menuitem"]')?.focus())
}

function closeMenu(returnFocus = false) {
  const i = menuFor.value
  menuFor.value = null
  if (returnFocus && i !== null) listEl.value?.querySelector<HTMLElement>(`[data-more="${i}"]`)?.focus()
}

function menuAction(fn: () => void) {
  fn()
  closeMenu()
}

function onDocPointer(e: PointerEvent) {
  if (menuFor.value !== null && !(e.target as HTMLElement | null)?.closest('.perf-more-wrap')) closeMenu()
}
onMounted(() => document.addEventListener('pointerdown', onDocPointer))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointer))

const publishedDate = (p: Performance) =>
  new Date(p.video.publishedAt).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })

/** 行のどこをクリックしても再生する（リンク・ボタン・メニュー上のクリックは除く） */
function onRowClick(index: number, e: MouseEvent) {
  const target = e.target as HTMLElement | null
  if (target?.closest('a, button, [role="menu"]')) return
  // テキスト選択中のクリックでは再生しない
  if (window.getSelection()?.toString()) return
  const p = props.items[index]
  if (!p || !playable(p)) return
  playFromHere(index)
}

function playFromHere(index: number) {
  const p = props.items[index]
  if (!p) return
  if (props.setlist) {
    // セトリでは、その曲から通しで再生する
    player.playList(props.items, { startIndex: index, shuffle: false })
  } else {
    player.playNow(p)
  }
}
</script>

<template>
  <ol ref="listEl" class="perf-list" :class="{ 'is-setlist': setlist }">
    <li
      v-for="(p, i) in items"
      :key="p.id"
      class="perf"
      :class="{ 'is-unavailable': !playable(p), 'is-current': isCurrent(p) }"
      @click="onRowClick(i, $event)"
    >
      <span v-if="numbered" class="perf-no">{{ i + 1 }}</span>
      <button
        class="perf-play"
        type="button"
        :disabled="!playable(p)"
        :aria-label="`${p.song.title} を再生`"
        @click="playFromHere(i)"
      >
        <AppIcon name="play" :size="22" />
      </button>

      <!-- 曲名・アーティスト（縦並び） -->
      <div class="perf-body">
        <NuxtLink class="perf-title" :to="`/songs/${p.song.id}`">{{ p.song.title }}</NuxtLink>
        <span v-if="p.song.artist" class="perf-artist">{{ p.song.artist }}</span>
        <div class="perf-meta">
          <!-- セトリでは枠情報欄がないので、枠内の位置をここに出す -->
          <span v-if="setlist" class="perf-time">{{ formatTime(p.startSec) }}〜{{ formatTime(p.endSec) }}</span>
          <SingerChips :singers="p.singers" />
          <span v-if="!playable(p)" class="badge badge-danger">再生不可</span>
        </div>
        <div v-if="p.note" class="perf-note">{{ p.note }}</div>
      </div>

      <!-- 枠情報（サムネ・配信日・タイトル）。セトリ表示では同じ動画なので省く -->
      <div v-if="!setlist" class="perf-video">
        <NuxtLink class="perf-video-thumb" :to="`/videos/${p.video.id}`" tabindex="-1" aria-hidden="true">
          <img :src="thumb(p)" alt="" width="96" height="54" loading="lazy" />
        </NuxtLink>
        <div class="perf-video-text">
          <span class="perf-video-date">
            {{ publishedDate(p) }}・{{ VIDEO_KIND_LABELS[p.video.kind] }}<template v-if="!p.video.isOwnChannel">・{{ p.video.channelTitle || '他チャンネル' }}</template
            >・<template v-if="p.video.kind === 'utawaku'">{{ formatTime(p.startSec) }}〜</template
            ><template v-else>{{ formatTime(p.endSec - p.startSec) }}</template>
          </span>
          <NuxtLink class="perf-video-title" :to="`/videos/${p.video.id}`" :title="p.video.title">{{ p.video.title }}</NuxtLink>
        </div>
      </div>

      <!-- PC: ホバー・フォーカス時だけ表示するボタン -->
      <div class="perf-actions">
        <button class="icon-btn" type="button" aria-label="次に再生" title="次に再生" :disabled="!playable(p)" @click="player.playNext([p])">
          <AppIcon name="playNext" />
        </button>
        <button class="icon-btn" type="button" aria-label="キューの最後に追加" title="キューの最後に追加" :disabled="!playable(p)" @click="player.enqueue([p])">
          <AppIcon name="add" />
        </button>
        <button class="icon-btn" type="button" aria-label="プレイリストに追加" title="プレイリストに追加" @click="dialog.open([p.id])">
          <AppIcon name="playlistAdd" />
        </button>
      </div>

      <!-- タッチ端末: 「⋯」メニューにまとめる -->
      <div class="perf-more-wrap" @keydown.esc="closeMenu(true)">
        <button
          class="icon-btn"
          type="button"
          :data-more="i"
          :aria-label="`${p.song.title} のメニュー`"
          aria-haspopup="menu"
          :aria-expanded="menuFor === i"
          @click="toggleMenu(i, $event)"
        >
          <AppIcon name="more" />
        </button>
        <div v-if="menuFor === i" class="perf-menu" :class="{ 'is-up': menuUp }" role="menu">
          <button type="button" role="menuitem" :disabled="!playable(p)" @click="menuAction(() => player.playNext([p]))">
            <AppIcon name="playNext" :size="18" />次に再生
          </button>
          <button type="button" role="menuitem" :disabled="!playable(p)" @click="menuAction(() => player.enqueue([p]))">
            <AppIcon name="add" :size="18" />キューの最後に追加
          </button>
          <button type="button" role="menuitem" @click="menuAction(() => dialog.open([p.id]))">
            <AppIcon name="playlistAdd" :size="18" />プレイリストに追加
          </button>
        </div>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.perf-list {
  list-style: none;
  margin: 0;
  padding: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.perf {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-top: 1px solid var(--border);
}
/* メニューがはみ出せるよう一覧に overflow: hidden を付けないので、角の丸みは行側で付ける */
.perf:first-child {
  border-top: 0;
  border-radius: var(--radius) var(--radius) 0 0;
}
.perf:last-child {
  border-radius: 0 0 var(--radius) var(--radius);
}
.perf:only-child {
  border-radius: var(--radius);
}
.perf:not(.is-unavailable) {
  cursor: pointer;
}
.perf:not(.is-unavailable):hover {
  background: var(--surface-2);
}
.perf.is-current {
  background: var(--accent-soft);
}
.perf.is-unavailable .perf-video-thumb img {
  filter: grayscale(1);
  opacity: 0.6;
}
.perf-no {
  flex: none;
  width: 1.6em;
  text-align: right;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

/* 再生ボタン */
.perf-play {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.perf:hover .perf-play:not(:disabled),
.perf-play:focus-visible,
.perf.is-current .perf-play {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.perf-play:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 曲名・アーティスト（縦並び） */
.perf-body {
  flex: 1 1 0;
  max-width: 480px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.perf-title {
  max-width: 100%;
  font-weight: 700;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.perf-artist {
  max-width: 100%;
  font-size: 0.85rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.perf-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.perf-time {
  font-variant-numeric: tabular-nums;
  font-size: 0.8rem;
  color: var(--muted);
}

/* 枠情報（サムネ・配信日・タイトル） */
.perf-video {
  /* 曲名欄と幅を分け合い、行の中ほどから始める */
  flex: 1 1 0;
  max-width: 420px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}
.perf-video-thumb {
  flex: none;
  display: block;
  width: 96px;
  height: 54px;
  border-radius: 6px;
  overflow: hidden;
  background: #222;
}
.perf-video-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.perf-video-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  font-size: 0.8rem;
}
.perf-video-date {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.perf-video-title {
  color: var(--text);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}
.perf-note {
  font-size: 0.8rem;
  color: var(--muted);
}
.perf-actions {
  display: flex;
  flex: none;
  /* 余った幅はここで吸収し、操作ボタンだけを右端に置く */
  margin-left: auto;
  opacity: 0;
  transition: opacity 0.15s;
}
.perf:hover .perf-actions,
.perf:focus-within .perf-actions,
.perf.is-current .perf-actions {
  opacity: 1;
}

.perf-more-wrap {
  position: relative;
  flex: none;
  display: none;
}
.perf-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 4px);
  z-index: 20;
  min-width: 200px;
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow);
}
.perf-menu.is-up {
  top: auto;
  bottom: calc(100% + 4px);
}
.perf-menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.92rem;
  text-align: left;
  cursor: pointer;
}
.perf-menu button:hover {
  background: var(--surface-2);
}
.perf-menu button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ホバーできない端末（タッチ）では「⋯」メニューに切り替える */
@media (hover: none), (pointer: coarse) {
  .perf-actions {
    display: none;
  }
  .perf-more-wrap {
    display: block;
    margin-left: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .perf-actions,
  .perf-play {
    transition: none;
  }
}

/* 狭い画面では枠情報を曲名の下に回す */
@media (max-width: 640px) {
  .perf {
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px;
  }
  .perf-no {
    display: none;
  }
  .perf-body {
    flex-basis: calc(100% - 100px);
    max-width: none;
  }
  .perf-video {
    order: 10;
    flex: 1 1 100%;
    max-width: none;
    padding-left: 48px;
  }
  .perf-video-thumb {
    width: 64px;
    height: 36px;
  }
  .perf-video-title {
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
}
</style>
