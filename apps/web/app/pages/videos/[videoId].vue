<script setup lang="ts">
import { VIDEO_KIND_LABELS, VIDEO_STATUS_LABELS, formatTime, youtubeWatchUrl } from '@nico/shared/client'
import { unwrap } from '~/utils/api'

const route = useRoute()
const videoId = computed(() => String(route.params.videoId))
const player = usePlayerStore()

const { data: video } = await useApiData(
  () => `video:${videoId.value}`,
  (api) => unwrap(api.api.videos[':videoId'].$get({ param: { videoId: videoId.value } })),
)

const available = computed(() => video.value?.status === 'available')
const published = computed(() =>
  video.value
    ? new Date(video.value.publishedAt).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric' })
    : '',
)

useSeoMeta({
  title: () => video.value?.title ?? '動画',
  ogTitle: () => `${video.value?.title ?? ''} | NICOMusicPlayer`,
  description: () =>
    video.value?.performances.length
      ? `セトリ: ${video.value.performances
          .slice(0, 10)
          .map((p) => p.song.title)
          .join(' / ')}`
      : '',
  ogImage: () => video.value?.thumbnailUrl ?? undefined,
})
</script>

<template>
  <div v-if="video" class="page">
    <header class="vhead">
      <img
        class="vthumb"
        :src="video.thumbnailUrl ?? `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`"
        alt=""
        width="320"
        height="180"
      />
      <div class="vinfo">
        <p class="row meta">
          <span class="badge badge-accent">{{ VIDEO_KIND_LABELS[video.kind] }}</span>
          <span v-if="!video.isOwnChannel" class="badge">他チャンネル</span>
          <span v-if="!available" class="badge badge-danger">{{ VIDEO_STATUS_LABELS[video.status] }}</span>
        </p>
        <h1>{{ video.title }}</h1>
        <p class="muted">
          <NuxtLink v-if="video.owner && !video.owner.isMain" :to="`/singers/${video.owner.slug}`">{{ video.channelTitle }}</NuxtLink>
          <span v-else>{{ video.channelTitle }}</span>
          ・{{ published }}<template v-if="video.durationSec">・{{ formatTime(video.durationSec) }}</template>
        </p>
        <div class="row">
          <button
            class="btn btn-primary"
            type="button"
            :disabled="!available || !video.performances.length"
            @click="player.playList(video.performances, { shuffle: false })"
          >
            <AppIcon name="play" :size="18" />{{ video.kind === 'utawaku' ? 'セトリを通しで再生' : '再生' }}
          </button>
          <button
            class="btn"
            type="button"
            :disabled="!available || !video.performances.length"
            @click="player.enqueue(video.performances)"
          >
            <AppIcon name="add" :size="18" />キューに追加
          </button>
          <a class="btn" :href="youtubeWatchUrl(video.id)" target="_blank" rel="noopener">
            YouTube で開く <AppIcon name="external" :size="16" />
          </a>
        </div>
      </div>
    </header>

    <section class="section">
      <h2>{{ video.kind === 'utawaku' ? 'セトリ' : '歌唱' }} <span class="muted count">{{ video.performances.length }} 曲</span></h2>
      <PerformanceList v-if="video.performances.length" :items="video.performances" setlist numbered />
      <p v-else class="empty card">セトリはまだ登録されていません</p>
    </section>
  </div>
</template>

<style scoped>
.vhead {
  display: flex;
  gap: 20px;
  align-items: flex-start;
}
.vthumb {
  width: 320px;
  max-width: 40%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: 12px;
}
.vinfo {
  flex: 1;
  min-width: 0;
}
.vinfo h1 {
  font-size: 1.3rem;
}
.vinfo p {
  margin: 0 0 10px;
}
.count {
  font-size: 0.9rem;
  font-weight: 400;
}
@media (max-width: 640px) {
  .vhead {
    flex-direction: column;
  }
  .vthumb {
    max-width: 100%;
    width: 100%;
  }
}
</style>
