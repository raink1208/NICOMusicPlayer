<script setup lang="ts">
import { formatTime } from '@nico/shared/client'

const player = usePlayerStore()
const dragFrom = ref<number | null>(null)
const dragOver = ref<number | null>(null)
const listEl = ref<HTMLElement | null>(null)

function thumb(videoId: string, url: string | null) {
  return url ?? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
}

function onDragStart(i: number, e: DragEvent) {
  dragFrom.value = i
  e.dataTransfer?.setData('text/plain', String(i))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onDrop(i: number) {
  if (dragFrom.value !== null) player.move(dragFrom.value, i)
  dragFrom.value = null
  dragOver.value = null
}

// 再生中の曲が見えるようにスクロールする
watch(
  () => player.currentIndex,
  async (i) => {
    await nextTick()
    const el = listEl.value?.querySelector<HTMLElement>(`[data-index="${i}"]`)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  },
)
</script>

<template>
  <ol ref="listEl" class="queue" aria-label="キュー">
    <li
      v-for="(item, i) in player.queue"
      :key="item.key"
      :data-index="i"
      class="q-item"
      :class="{
        'is-current': i === player.currentIndex,
        'is-unplayable': !player.isPlayable(item),
        'is-dragover': dragOver === i && dragFrom !== i,
      }"
      draggable="true"
      @dragstart="onDragStart(i, $event)"
      @dragover.prevent="dragOver = i"
      @dragleave="dragOver = null"
      @drop.prevent="onDrop(i)"
      @dragend="dragFrom = null; dragOver = null"
    >
      <span class="q-handle" aria-hidden="true"><AppIcon name="drag" :size="16" /></span>
      <button
        class="q-main"
        type="button"
        :aria-current="i === player.currentIndex ? 'true' : undefined"
        :aria-label="`${item.performance.song.title} を再生`"
        @click="player.jumpTo(i)"
      >
        <img :src="thumb(item.performance.video.id, item.performance.video.thumbnailUrl)" alt="" width="64" height="36" loading="lazy" />
        <span class="q-text">
          <span class="q-title">
            <AppIcon v-if="i === player.currentIndex && player.isPlaying" name="play" :size="14" class="q-playing" />
            {{ item.performance.song.title }}
          </span>
          <span class="q-sub">
            {{ item.performance.song.artist }}
            <template v-if="!player.isPlayable(item)"> ・再生不可</template>
          </span>
        </span>
        <span class="q-dur">{{ formatTime(item.performance.endSec - item.performance.startSec) }}</span>
      </button>
      <span class="q-actions">
        <button class="icon-btn icon-btn-sm" type="button" aria-label="上へ移動" :disabled="i === 0" @click="player.move(i, i - 1)">
          <AppIcon name="up" :size="16" />
        </button>
        <button
          class="icon-btn icon-btn-sm"
          type="button"
          aria-label="下へ移動"
          :disabled="i === player.queue.length - 1"
          @click="player.move(i, i + 1)"
        >
          <AppIcon name="down" :size="16" />
        </button>
        <button class="icon-btn icon-btn-sm" type="button" aria-label="キューから削除" @click="player.removeAt(i)">
          <AppIcon name="close" :size="16" />
        </button>
      </span>
    </li>
  </ol>
</template>

<style scoped>
.queue {
  list-style: none;
  margin: 0;
  padding: 4px 0 16px;
}
.q-item {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px 2px 4px;
  border-top: 2px solid transparent;
}
.q-item.is-current {
  background: var(--accent-soft);
}
.q-item.is-unplayable {
  opacity: 0.55;
}
.q-item.is-dragover {
  border-top-color: var(--accent);
}
.q-handle {
  color: var(--muted);
  cursor: grab;
  padding: 0 2px;
}
.q-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px;
  border: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  border-radius: 6px;
}
.q-main img {
  width: 64px;
  height: 36px;
  object-fit: cover;
  border-radius: 4px;
  flex: none;
}
.q-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.q-title,
.q-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.q-title {
  font-size: 0.9rem;
  font-weight: 600;
}
.q-playing {
  color: var(--accent);
}
.q-sub {
  font-size: 0.78rem;
  color: var(--muted);
}
.q-dur {
  font-size: 0.78rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.q-actions {
  display: flex;
  opacity: 0.35;
}
.q-item:hover .q-actions,
.q-item:focus-within .q-actions {
  opacity: 1;
}
@media (hover: none) {
  .q-actions {
    opacity: 1;
  }
}
</style>
