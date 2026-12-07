<script setup lang="ts">
import { unwrap, errorMessage } from '~/utils/api'

const player = usePlayerStore()
const toast = useToastStore()
const { $api } = useNuxtApp()

const [{ data: singers }, { data: recent }, { data: utawaku }] = await Promise.all([
  useApiData('singers', (api) => unwrap(api.api.singers.$get())),
  useApiData('recent-performances', (api) => unwrap(api.api.performances.$get({ query: { limit: '12' } }))),
  useApiData('recent-utawaku', (api) => unwrap(api.api.videos.$get({ query: { kind: 'utawaku', limit: '8' } }))),
])

const main = computed(() => singers.value?.find((s) => s.isMain) ?? null)
const partners = computed(() => singers.value?.filter((s) => !s.isMain) ?? [])

const busy = ref(false)
async function playRandom() {
  busy.value = true
  try {
    const { items } = await unwrap($api.api.performances.random.$get({ query: { count: '50' } }))
    player.playList(items, { shuffle: false })
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    busy.value = false
  }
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
    <section v-if="main" class="hero" :style="main.themeColor ? { '--brand': main.themeColor } : undefined">
      <div class="hero-icon">
        <img v-if="main.iconUrl" :src="main.iconUrl" alt="" width="88" height="88" />
        <span v-else aria-hidden="true">{{ main.name.slice(-2) }}</span>
      </div>
      <div class="hero-body">
        <h1>{{ main.name }}の歌</h1>
        <p class="muted">歌枠アーカイブと歌ってみたを、1曲ずつ探して連続再生できます。</p>
        <div class="row">
          <button class="btn btn-primary" type="button" :disabled="busy" @click="playRandom">
            <AppIcon name="shuffle" :size="18" />ランダム再生
          </button>
          <NuxtLink class="btn" to="/search">すべての歌唱を見る</NuxtLink>
          <NuxtLink class="btn" :to="`/singers/${main.slug}`">プロフィール</NuxtLink>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>新着の歌唱</h2>
        <NuxtLink to="/search">もっと見る</NuxtLink>
      </div>
      <PerformanceList v-if="recent?.items.length" :items="recent.items" />
      <p v-else class="empty card">まだ歌唱が登録されていません</p>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>新着の歌枠</h2>
        <NuxtLink to="/search?kind=utawaku">歌枠の歌唱を見る</NuxtLink>
      </div>
      <div v-if="utawaku?.length" class="video-grid">
        <VideoCard v-for="v in utawaku" :key="v.id" :video="v" />
      </div>
      <p v-else class="empty card">まだ歌枠が登録されていません</p>
    </section>

    <section v-if="partners.length" class="section">
      <div class="section-head">
        <h2>コラボ相手</h2>
      </div>
      <ul class="partners">
        <li v-for="s in partners" :key="s.id">
          <NuxtLink :to="`/singers/${s.slug}`" class="partner" :style="s.themeColor ? { '--chip': s.themeColor } : undefined">
            <img v-if="s.iconUrl" :src="s.iconUrl" alt="" width="40" height="40" />
            <span v-else class="partner-dot" aria-hidden="true">{{ s.name.slice(0, 1) }}</span>
            <span>{{ s.name }}</span>
          </NuxtLink>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.hero {
  display: flex;
  gap: 20px;
  align-items: center;
  padding: 24px;
  border-radius: 20px;
  background:
    radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--brand, var(--accent)) 18%, transparent), transparent 60%),
    var(--surface);
  border: 1px solid var(--border);
}
.hero h1 {
  font-size: 1.7rem;
  margin-bottom: 4px;
}
.hero p {
  margin: 0 0 14px;
}
.hero-icon {
  flex: none;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-soft);
  color: var(--accent-strong);
  font-weight: 700;
  font-size: 1.4rem;
  border: 3px solid var(--brand, var(--accent));
}
.video-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}
.partners {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.partner {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px 6px 6px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
}
.partner img,
.partner-dot {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
}
.partner-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--chip, var(--accent-soft));
  color: #fff;
  font-weight: 700;
}
@media (max-width: 640px) {
  .hero {
    flex-direction: column;
    text-align: center;
  }
  .hero .row {
    justify-content: center;
  }
}
</style>
