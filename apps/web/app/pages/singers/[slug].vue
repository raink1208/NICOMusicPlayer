<script setup lang="ts">
import type { Performance } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const player = usePlayerStore()
const toast = useToastStore()
const { $api } = useNuxtApp()

const [{ data: singer }, { data: page }, { data: videos }] = await Promise.all([
  useApiData(
    () => `singer:${slug.value}`,
    (api) => unwrap(api.api.singers[':slug'].$get({ param: { slug: slug.value } })),
  ),
  useApiData(
    () => `singer-perfs:${slug.value}`,
    (api) => unwrap(api.api.performances.$get({ query: { singer: slug.value } })),
  ),
  useApiData(
    () => `singer-videos:${slug.value}`,
    (api) => unwrap(api.api.videos.$get({ query: { singer: slug.value, limit: '24' } })),
  ),
])

const extra = ref<Performance[]>([])
const cursor = ref<string | null>(null)
watch(
  page,
  (p) => {
    extra.value = []
    cursor.value = p?.nextCursor ?? null
  },
  { immediate: true },
)
const items = computed(() => [...(page.value?.items ?? []), ...extra.value])

async function loadMore() {
  if (!cursor.value) return
  try {
    const next = await unwrap($api.api.performances.$get({ query: { singer: slug.value, cursor: cursor.value } }))
    extra.value = [...extra.value, ...next.items]
    cursor.value = next.nextCursor
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

async function playAll(shuffle: boolean) {
  const all = cursor.value ? await fetchAllPerformances($api, { singer: slug.value }) : items.value
  player.playList(
    all.filter((p) => p.video.status === 'available'),
    { shuffle },
  )
}

const heading = computed(() => (singer.value?.isMain ? singer.value.name : `${singer.value?.name}との歌唱`))

useSeoMeta({
  title: () => singer.value?.name ?? '歌唱者',
  ogTitle: () => `${singer.value?.name ?? ''} | NICOMusicPlayer`,
  description: () => `${singer.value?.name}の歌唱 ${singer.value?.performanceCount ?? 0} 曲`,
  ogImage: () => singer.value?.iconUrl ?? items.value[0]?.video.thumbnailUrl ?? undefined,
})
</script>

<template>
  <div v-if="singer" class="page">
    <header class="profile" :style="singer.themeColor ? { '--brand': singer.themeColor } : undefined">
      <div class="avatar">
        <img v-if="singer.iconUrl" :src="singer.iconUrl" alt="" width="72" height="72" />
        <span v-else aria-hidden="true">{{ singer.name.slice(0, 1) }}</span>
      </div>
      <div>
        <h1>{{ heading }}</h1>
        <p class="muted">
          <span v-if="singer.nameKana">{{ singer.nameKana }}・</span>
          {{ singer.performanceCount }} 曲・{{ singer.videoCount }} 本の動画
          <template v-if="singer.youtubeChannelId">
            ・<a :href="`https://www.youtube.com/channel/${singer.youtubeChannelId}`" target="_blank" rel="noopener">
              YouTube チャンネル <AppIcon name="external" :size="14" />
            </a>
          </template>
        </p>
        <div class="row">
          <button class="btn btn-primary" type="button" :disabled="!items.length" @click="playAll(false)">
            <AppIcon name="play" :size="18" />すべて再生
          </button>
          <button class="btn" type="button" :disabled="!items.length" @click="playAll(true)">
            <AppIcon name="shuffle" :size="18" />シャッフル再生
          </button>
        </div>
      </div>
    </header>

    <section class="section">
      <h2>{{ singer.isMain ? '歌唱' : '一緒に歌った歌唱' }}</h2>
      <PerformanceList v-if="items.length" :items="items" />
      <p v-else class="empty card">まだ歌唱が登録されていません</p>
      <div v-if="cursor" class="more">
        <button class="btn" type="button" @click="loadMore">さらに読み込む</button>
      </div>
    </section>

    <section v-if="videos?.length" class="section">
      <h2>{{ singer.isMain ? '動画' : '共演した動画' }}</h2>
      <div class="video-grid">
        <VideoCard v-for="v in videos" :key="v.id" :video="v" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.profile {
  display: flex;
  gap: 16px;
  align-items: center;
}
.profile h1 {
  margin-bottom: 2px;
}
.profile p {
  margin: 0 0 10px;
}
.avatar {
  flex: none;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-soft);
  color: var(--accent-strong);
  font-size: 1.6rem;
  font-weight: 700;
  border: 3px solid var(--brand, var(--accent));
}
.video-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}
.more {
  display: flex;
  justify-content: center;
  margin-top: 16px;
}
</style>
