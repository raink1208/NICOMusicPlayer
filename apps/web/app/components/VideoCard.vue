<script setup lang="ts">
import { VIDEO_KIND_LABELS, type VideoSummary } from '@nico/shared/client'

const props = defineProps<{ video: VideoSummary }>()
const thumb = computed(() => props.video.thumbnailUrl ?? `https://i.ytimg.com/vi/${props.video.id}/mqdefault.jpg`)
const date = computed(() =>
  new Date(props.video.publishedAt).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'short', day: 'numeric' }),
)
</script>

<template>
  <NuxtLink :to="`/videos/${video.id}`" class="vcard">
    <span class="vcard-thumb">
      <img :src="thumb" alt="" loading="lazy" width="320" height="180" />
      <span v-if="video.status !== 'available'" class="badge badge-danger vcard-status">再生不可</span>
    </span>
    <span class="vcard-title">{{ video.title }}</span>
    <span class="vcard-meta">
      {{ VIDEO_KIND_LABELS[video.kind] }}・{{ date }}<template v-if="!video.isOwnChannel">・{{ video.channelTitle }}</template>
    </span>
  </NuxtLink>
</template>

<style scoped>
.vcard {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--text);
  text-decoration: none;
}
.vcard:hover .vcard-title {
  text-decoration: underline;
}
.vcard-thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  overflow: hidden;
  background: #222;
}
.vcard-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.vcard-status {
  position: absolute;
  left: 6px;
  top: 6px;
}
.vcard-title {
  font-weight: 600;
  font-size: 0.9rem;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.vcard-meta {
  font-size: 0.78rem;
  color: var(--muted);
}
</style>
