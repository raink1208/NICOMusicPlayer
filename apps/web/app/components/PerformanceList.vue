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
    >
      <span v-if="numbered" class="perf-no">{{ i + 1 }}</span>
      <button
        class="perf-thumb"
        type="button"
        :disabled="!playable(p)"
        :aria-label="`${p.song.title} を再生`"
        @click="playFromHere(i)"
      >
        <img :src="thumb(p)" alt="" width="128" height="72" loading="lazy" />
        <span class="perf-play" aria-hidden="true"><AppIcon name="play" :size="22" /></span>
        <span class="perf-dur">{{ formatTime(p.endSec - p.startSec) }}</span>
      </button>

      <div class="perf-body">
        <div class="perf-title">
          <NuxtLink :to="`/songs/${p.song.id}`">{{ p.song.title }}</NuxtLink>
          <span v-if="p.song.artist" class="perf-artist">{{ p.song.artist }}</span>
        </div>
        <div class="perf-meta">
          <span v-if="setlist" class="perf-time">{{ formatTime(p.startSec) }}〜{{ formatTime(p.endSec) }}</span>
          <SingerChips :singers="p.singers" />
          <span v-if="!playable(p)" class="badge badge-danger">再生不可</span>
        </div>
        <div v-if="!setlist" class="perf-video">
          <NuxtLink :to="`/videos/${p.video.id}`">{{ p.video.title }}</NuxtLink>
          <span class="muted">
            ・{{ VIDEO_KIND_LABELS[p.video.kind] }}<template v-if="!p.video.isOwnChannel">・{{ p.video.channelTitle || '他チャンネル' }}</template
            ><template v-if="p.video.kind === 'utawaku'">・{{ formatTime(p.startSec) }}〜</template>
          </span>
        </div>
        <div v-if="p.note" class="perf-note">{{ p.note }}</div>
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
.perf.is-current {
  background: var(--accent-soft);
}
.perf.is-unavailable .perf-thumb img {
  filter: grayscale(1);
  opacity: 0.6;
}
.perf-no {
  width: 1.6em;
  text-align: right;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.perf-thumb {
  position: relative;
  flex: none;
  width: 128px;
  height: 72px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  overflow: hidden;
  background: #222;
  cursor: pointer;
}
.perf-thumb:disabled {
  cursor: not-allowed;
}
.perf-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.perf-play {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: rgb(0 0 0 / 25%);
  opacity: 0;
  transition: opacity 0.15s;
}
.perf-thumb:hover .perf-play,
.perf-thumb:focus-visible .perf-play {
  opacity: 1;
}
.perf-dur {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgb(0 0 0 / 75%);
  color: #fff;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
}
.perf-body {
  flex: 1;
  min-width: 0;
}
.perf-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
}
.perf-title a {
  font-weight: 700;
  color: var(--text);
}
.perf-artist {
  font-size: 0.85rem;
  color: var(--muted);
}
.perf-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}
.perf-time {
  font-variant-numeric: tabular-nums;
  font-size: 0.85rem;
  color: var(--muted);
}
.perf-video {
  margin-top: 2px;
  font-size: 0.8rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.perf-video a {
  color: var(--muted);
}
.perf-note {
  font-size: 0.8rem;
  color: var(--muted);
}
.perf-actions {
  display: flex;
  flex: none;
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
  }
}

@media (prefers-reduced-motion: reduce) {
  .perf-actions,
  .perf-play {
    transition: none;
  }
}

@media (max-width: 640px) {
  .perf {
    gap: 8px;
    padding: 8px;
  }
  .perf-thumb {
    width: 96px;
    height: 54px;
  }
  .perf-no {
    display: none;
  }
}
</style>
