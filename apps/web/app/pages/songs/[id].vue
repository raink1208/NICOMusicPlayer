<script setup lang="ts">
import { unwrap } from '~/utils/api'

const route = useRoute()
const id = computed(() => String(route.params.id))
const player = usePlayerStore()

const { data: song } = await useApiData(
  () => `song:${id.value}`,
  (api) => unwrap(api.api.songs[':id'].$get({ param: { id: id.value } })),
)

const playable = computed(() => song.value?.performances.filter((p) => p.video.status === 'available') ?? [])
const soloCount = computed(() => song.value?.performances.filter((p) => p.singers.length <= 1).length ?? 0)

useSeoMeta({
  title: () => (song.value ? `${song.value.title}${song.value.artist ? ` / ${song.value.artist}` : ''}` : '楽曲'),
  ogTitle: () => `${song.value?.title ?? ''} | NICOMusicPlayer`,
  description: () => `「${song.value?.title}」の歌唱 ${song.value?.performances.length ?? 0} 件`,
  ogImage: () => song.value?.performances[0]?.video.thumbnailUrl ?? undefined,
})
</script>

<template>
  <div v-if="song" class="page">
    <header>
      <p class="muted eyebrow">楽曲</p>
      <h1>{{ song.title }}</h1>
      <p class="muted">
        <span v-if="song.artist">原曲: {{ song.artist }}・</span>
        歌唱 {{ song.performances.length }} 件（ソロ {{ soloCount }}・コラボ {{ song.performances.length - soloCount }}）
      </p>
      <div v-if="song.tags.length" class="row tags">
        <NuxtLink v-for="t in song.tags" :key="t.id" :to="{ path: '/search', query: { tag: String(t.id) } }" class="badge badge-accent">
          #{{ t.name }}
        </NuxtLink>
      </div>
      <div class="row">
        <button class="btn btn-primary" type="button" :disabled="!playable.length" @click="player.playList(playable, { shuffle: false })">
          <AppIcon name="play" :size="18" />すべて再生
        </button>
        <button class="btn" type="button" :disabled="!playable.length" @click="player.playList(playable, { shuffle: true })">
          <AppIcon name="shuffle" :size="18" />シャッフル再生
        </button>
      </div>
    </header>

    <section class="section">
      <h2>歌唱の一覧</h2>
      <PerformanceList v-if="song.performances.length" :items="song.performances" />
      <p v-else class="empty card">まだ歌唱が登録されていません</p>
    </section>
  </div>
</template>

<style scoped>
.eyebrow {
  margin: 0;
  font-size: 0.85rem;
}
header p {
  margin: 0 0 10px;
}
.tags {
  margin-bottom: 12px;
}
</style>
