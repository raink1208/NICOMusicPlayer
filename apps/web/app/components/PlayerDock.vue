<script setup lang="ts">
import { formatTime } from '@nico/shared/client'

const player = usePlayerStore()
const dialog = usePlaylistDialogStore()
const host = ref<HTMLElement | null>(null)

const cur = computed(() => player.current?.performance ?? null)
const others = computed(() => cur.value?.singers.filter((s) => !s.isMain) ?? [])
const progress = computed(() => (player.durationSec > 0 ? (player.positionSec / player.durationSec) * 100 : 0))
const repeatLabel = computed(
  () => ({ off: 'リピート: なし', all: 'リピート: 全曲', one: 'リピート: 1曲' })[player.repeat],
)

let muted = false
let volumeBeforeMute = 80
function toggleMute() {
  if (player.volume > 0) {
    volumeBeforeMute = player.volume
    player.setVolume(0)
    muted = true
  } else {
    player.setVolume(muted ? volumeBeforeMute : 80)
    muted = false
  }
}

function onSeekInput(e: Event) {
  player.seek(Number((e.target as HTMLInputElement).value))
}
function onVolumeInput(e: Event) {
  player.setVolume(Number((e.target as HTMLInputElement).value))
}

function saveQueue() {
  dialog.open(
    player.queue.map((i) => i.performance.id),
    { createOnly: true },
  )
}

function confirmClear() {
  if (window.confirm('キューを空にしますか？')) {
    player.clear()
    player.expanded = false
  }
}

/** 10.3 キーボードショートカット（入力欄にフォーカスがあるときは無効） */
function onKeydown(e: KeyboardEvent) {
  const target = e.target as HTMLElement | null
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
  if (target?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
  if (!player.current) return
  switch (e.key) {
    case ' ':
      // ボタンやリンク上の Space は既定の動作（クリック）に任せる
      if (target?.closest('button, a, [role="button"]')) return
      e.preventDefault()
      player.toggle()
      break
    case 'ArrowRight':
      e.preventDefault()
      if (e.shiftKey) player.next()
      else player.seekBy(5)
      break
    case 'ArrowLeft':
      e.preventDefault()
      if (e.shiftKey) player.prev()
      else player.seekBy(-5)
      break
    case 's':
    case 'S':
      player.toggleShuffle()
      break
    case 'r':
    case 'R':
      player.cycleRepeat()
      break
  }
}

onMounted(() => {
  // YT.Player は渡した要素を iframe に置き換えるため、Vue が管理しない要素を渡す
  const el = document.createElement('div')
  host.value?.appendChild(el)
  player.mount(el)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  player.unmount()
})

watch(
  () => player.expanded,
  (v) => {
    document.documentElement.style.overflow = v ? 'hidden' : ''
  },
)
</script>

<template>
  <aside class="dock" :class="{ 'is-expanded': player.expanded, 'is-empty': !cur }" aria-label="プレイヤー">
    <div class="dock-head">
      <button class="icon-btn" type="button" aria-label="プレイヤーを閉じる" @click="player.expanded = false">
        <AppIcon name="expandMore" />
      </button>
      <span>再生中</span>
    </div>

    <!-- 映像は常に 356×200px 以上で表示し、他の要素で覆わない -->
    <div class="dock-video">
      <div ref="host" class="dock-video-host" />
    </div>

    <div v-if="cur" class="dock-mini">
      <button class="mini-info" type="button" aria-label="プレイヤーとキューを開く" @click="player.expanded = true">
        <span class="mini-title">{{ cur.song.title }}</span>
        <span class="mini-sub">{{ cur.song.artist || cur.video.title }}</span>
      </button>
      <button class="icon-btn" type="button" :aria-label="player.isPlaying ? '一時停止' : '再生'" @click="player.toggle()">
        <AppIcon :name="player.isPlaying ? 'pause' : 'play'" :size="26" />
      </button>
      <button class="icon-btn" type="button" aria-label="次の曲" @click="player.next()">
        <AppIcon name="next" />
      </button>
      <button class="icon-btn" type="button" aria-label="プレイヤーとキューを開く" @click="player.expanded = true">
        <AppIcon name="expandLess" />
      </button>
      <div class="mini-progress" aria-hidden="true"><span :style="{ width: `${progress}%` }" /></div>
    </div>

    <div class="dock-full">
      <div v-if="!cur" class="dock-empty">
        <AppIcon name="queue" :size="32" />
        <p>曲を選ぶとここで再生されます</p>
      </div>

      <template v-else>
        <div class="now">
          <NuxtLink :to="`/songs/${cur.song.id}`" class="now-title">{{ cur.song.title }}</NuxtLink>
          <div class="now-sub">
            <span v-if="cur.song.artist">{{ cur.song.artist }}</span>
            <span v-if="others.length" class="badge badge-accent">with {{ others.map((s) => s.name).join('、') }}</span>
          </div>
          <NuxtLink :to="`/videos/${cur.video.id}`" class="now-video">{{ cur.video.title }}</NuxtLink>
        </div>

        <div class="seek">
          <span class="time">{{ formatTime(player.positionSec) }}</span>
          <input
            class="range"
            type="range"
            min="0"
            :max="Math.max(1, player.durationSec)"
            step="1"
            :value="Math.floor(player.positionSec)"
            aria-label="再生位置"
            :aria-valuetext="`${formatTime(player.positionSec)} / ${formatTime(player.durationSec)}`"
            :style="{ '--progress': `${progress}%` }"
            @input="onSeekInput"
          />
          <span class="time">{{ formatTime(player.durationSec) }}</span>
        </div>

        <div class="controls">
          <button
            class="icon-btn"
            type="button"
            aria-label="シャッフル"
            :aria-pressed="player.shuffle"
            title="シャッフル (S)"
            @click="player.toggleShuffle()"
          >
            <AppIcon name="shuffle" />
          </button>
          <button class="icon-btn" type="button" aria-label="前の曲" title="前の曲 (Shift+←)" @click="player.prev()">
            <AppIcon name="prev" :size="26" />
          </button>
          <button
            class="icon-btn play-btn"
            type="button"
            :aria-label="player.isPlaying ? '一時停止' : '再生'"
            title="再生 / 一時停止 (Space)"
            @click="player.toggle()"
          >
            <AppIcon :name="player.isPlaying ? 'pause' : 'play'" :size="30" />
          </button>
          <button class="icon-btn" type="button" aria-label="次の曲" title="次の曲 (Shift+→)" @click="player.next()">
            <AppIcon name="next" :size="26" />
          </button>
          <button
            class="icon-btn"
            type="button"
            :aria-label="repeatLabel"
            :aria-pressed="player.repeat !== 'off'"
            :title="`${repeatLabel} (R)`"
            @click="player.cycleRepeat()"
          >
            <AppIcon :name="player.repeat === 'one' ? 'repeatOne' : 'repeat'" />
          </button>
        </div>

        <div class="volume">
          <button class="icon-btn icon-btn-sm" type="button" :aria-label="player.volume > 0 ? 'ミュート' : 'ミュート解除'" @click="toggleMute">
            <AppIcon :name="player.volume > 0 ? 'volume' : 'volumeOff'" :size="18" />
          </button>
          <input
            class="range"
            type="range"
            min="0"
            max="100"
            step="1"
            :value="player.volume"
            aria-label="音量"
            :style="{ '--progress': `${player.volume}%` }"
            @input="onVolumeInput"
          />
        </div>

        <div class="queue-head">
          <h2>キュー <span class="muted">{{ player.queue.length }} 曲</span></h2>
          <div class="row">
            <button class="btn btn-sm" type="button" @click="saveQueue">
              <AppIcon name="playlistAdd" :size="16" />保存
            </button>
            <button class="btn btn-sm" type="button" @click="confirmClear">全消去</button>
          </div>
        </div>
        <QueueList class="queue-list" />
      </template>
    </div>
  </aside>
</template>

<style scoped>
.dock {
  display: flex;
  flex-direction: column;
  background: var(--surface);
}
.dock-video {
  position: relative;
  background: #000;
}
.dock-video-host,
.dock-video-host :deep(iframe) {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
/* ホバーやクリックで YouTube のタイトルバー・一時停止オーバーレイが出ないよう、iframe への操作を遮断する */
.dock-video-host :deep(iframe) {
  pointer-events: none;
}
.dock-head {
  display: none;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  font-weight: 600;
}

.dock-mini {
  position: relative;
  display: none;
  align-items: center;
  gap: 2px;
  padding: 4px 6px 6px 12px;
}
.mini-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  border: 0;
  background: transparent;
  padding: 4px 0;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.mini-title,
.mini-sub {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mini-title {
  font-weight: 600;
}
.mini-sub {
  font-size: 0.8rem;
  color: var(--muted);
}
.mini-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: var(--surface-2);
}
.mini-progress span {
  display: block;
  height: 100%;
  background: var(--accent);
}

.dock-full {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  padding: 12px 16px 0;
}
.dock-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 16px;
  color: var(--muted);
  text-align: center;
}

.now-title {
  display: block;
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text);
}
.now-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  color: var(--muted);
  font-size: 0.9rem;
}
.now-video {
  display: block;
  margin-top: 2px;
  font-size: 0.8rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seek,
.volume {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.time {
  font-variant-numeric: tabular-nums;
  font-size: 0.8rem;
  color: var(--muted);
  min-width: 3.2em;
  text-align: center;
}
.range {
  flex: 1;
  appearance: none;
  height: 6px;
  border-radius: 999px;
  background: linear-gradient(to right, var(--accent) var(--progress, 0%), var(--surface-2) var(--progress, 0%));
  cursor: pointer;
}
.range::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--accent);
  border: 2px solid var(--surface);
  box-shadow: 0 0 0 1px var(--accent);
}
.range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--accent);
  border: 2px solid var(--surface);
}
.volume {
  max-width: 220px;
  margin-left: auto;
  margin-right: auto;
}

.controls {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.play-btn {
  width: 52px;
  height: 52px;
  background: var(--accent);
  color: var(--on-accent);
}
.play-btn:hover {
  background: var(--accent-strong);
}

.queue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.queue-head h2 {
  margin: 0;
  font-size: 1rem;
}
.queue-head .muted {
  font-weight: 400;
  font-size: 0.85rem;
}
.queue-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0 -16px;
}

/* ---- スマホ・タブレット（下部のミニプレイヤー / 全画面のプレイヤー） ---- */
@media (max-width: 1023.98px) {
  .dock {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 40;
    border-top: 1px solid var(--border);
    box-shadow: var(--shadow-up);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .dock.is-empty {
    display: none;
  }
  .dock-mini {
    display: flex;
    order: 0;
  }
  .dock-video {
    order: 1;
    width: 356px;
    height: 200px;
    margin: 0 auto 6px;
    border-radius: 8px;
    overflow: hidden;
  }
  .dock-full {
    display: none;
  }

  .dock.is-expanded {
    top: 0;
    overflow-y: auto;
    padding-top: env(safe-area-inset-top);
  }
  .dock.is-expanded .dock-head {
    display: flex;
    order: -1;
  }
  .dock.is-expanded .dock-mini {
    display: none;
  }
  .dock.is-expanded .dock-video {
    width: 100%;
    max-width: 720px;
    height: auto;
    aspect-ratio: 16 / 9;
    min-height: 200px;
    border-radius: 0;
    margin: 0 auto;
  }
  .dock.is-expanded .dock-full {
    display: flex;
    order: 2;
    flex: none;
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
  }
  .dock.is-expanded .queue-list {
    overflow: visible;
  }
}

/* ---- PC（右カラムに常に表示） ---- */
@media (min-width: 1024px) {
  .dock {
    height: 100%;
  }
  .dock-video {
    width: 100%;
    aspect-ratio: 16 / 9;
    min-height: 200px;
  }
  .dock.is-empty .dock-video {
    display: none;
  }
}
</style>
