<script setup lang="ts">
import { unwrap } from '~/utils/api'

const [{ data: singers }, { data: recent }, { data: covers }, { data: utawaku }, { data: stats }] = await Promise.all([
  useApiData('singers', (api) => unwrap(api.api.singers.$get())),
  useApiData('recent-performances', (api) => unwrap(api.api.performances.$get({ query: { limit: '12' } }))),
  useApiData('recent-covers', (api) => unwrap(api.api.videos.$get({ query: { kind: 'cover', limit: '30' } }))),
  useApiData('recent-utawaku', (api) => unwrap(api.api.videos.$get({ query: { kind: 'utawaku', limit: '30' } }))),
  // 集計が取れなくてもトップページは表示する（プロフィールの数字だけ出さない）
  useApiData('site-stats', (api) => unwrap(api.api.stats.$get()), { fatal: false }),
])

const main = computed(() => singers.value?.find((s) => s.isMain) ?? null)

/** 歌ってみたと歌枠をまとめ、アップロード（公開）日の新しい順に並べる */
const videos = computed(() =>
  [...(covers.value ?? []), ...(utawaku.value ?? [])]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 30),
)

// ---- 動画の横スクロール ----
const rail = ref<HTMLElement | null>(null)
function scrollRail(dir: 1 | -1) {
  const el = rail.value
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: reduce ? 'auto' : 'smooth' })
}

useSeoMeta({
  title: '',
  description: () => `${main.value?.name ?? '判決にこ'}の歌枠アーカイブと歌ってみたを1曲ずつ検索・連続再生できる非公式プレイヤー`,
  ogTitle: 'NICOMusicPlayer',
  ogDescription: () => `${main.value?.name ?? '判決にこ'}の歌枠・歌ってみたを曲単位で連続再生`,
  ogImage: () => recent.value?.items[0]?.video.thumbnailUrl ?? undefined,
})
</script>

<template>
  <div class="page">
    <ProfileCard v-if="main" :singer="main" :stats="stats ?? null" />
    <h1 v-else class="visually-hidden">NICOMusicPlayerの歌</h1>

    <section class="section" :class="{ first: !main }" aria-labelledby="videos-head">
      <div class="section-head">
        <h2 id="videos-head">動画</h2>
        <div class="row">
          <NuxtLink to="/search">すべての歌唱を見る</NuxtLink>
          <button class="icon-btn icon-btn-sm rail-btn" type="button" aria-label="前の動画へ" @click="scrollRail(-1)">
            <AppIcon name="prev" :size="18" />
          </button>
          <button class="icon-btn icon-btn-sm rail-btn" type="button" aria-label="次の動画へ" @click="scrollRail(1)">
            <AppIcon name="next" :size="18" />
          </button>
        </div>
      </div>
      <ul
        v-if="videos.length"
        ref="rail"
        class="rail"
        tabindex="0"
        aria-label="歌ってみた・歌枠（新しい順）"
        @keydown.right.prevent="scrollRail(1)"
        @keydown.left.prevent="scrollRail(-1)"
      >
        <li v-for="v in videos" :key="v.id" class="rail-item">
          <VideoCard :video="v" />
        </li>
      </ul>
      <p v-else class="empty card">まだ動画が登録されていません</p>
    </section>

    <section class="section" aria-labelledby="perf-head">
      <div class="section-head">
        <h2 id="perf-head">歌唱リスト</h2>
        <NuxtLink to="/search">もっと見る</NuxtLink>
      </div>
      <PerformanceList v-if="recent?.items.length" :items="recent.items" />
      <p v-else class="empty card">まだ歌唱が登録されていません</p>
    </section>
  </div>
</template>

<style scoped>
.section.first {
  margin-top: 0;
}
.rail {
  list-style: none;
  margin: 0 -16px;
  padding: 4px 16px 12px;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 220px;
  gap: 16px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 16px;
  overscroll-behavior-x: contain;
}
.rail-item {
  scroll-snap-align: start;
  min-width: 0;
}
@media (max-width: 640px) {
  .rail {
    grid-auto-columns: 62%;
  }
}
@media (hover: none), (pointer: coarse) {
  .rail-btn {
    display: none;
  }
}
</style>
