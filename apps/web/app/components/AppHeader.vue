<script setup lang="ts">
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const q = ref(typeof route.query.q === 'string' ? route.query.q : '')

watch(
  () => route.query.q,
  (v) => {
    q.value = typeof v === 'string' ? v : ''
  },
)

function submit() {
  const query = { ...(route.path === '/search' ? route.query : {}), q: q.value || undefined, cursor: undefined }
  router.push({ path: '/search', query })
}
</script>

<template>
  <header class="header">
    <NuxtLink to="/" class="brand" aria-label="NICOMusicPlayer トップへ">
      <img src="/favicon.svg" alt="" width="28" height="28" />
      <span class="brand-name">NICOMusicPlayer</span>
    </NuxtLink>

    <form class="search" role="search" @submit.prevent="submit">
      <label for="header-search" class="visually-hidden">曲名・アーティスト・動画タイトルで検索</label>
      <input
        id="header-search"
        v-model="q"
        class="input search-input"
        type="search"
        placeholder="曲名・アーティストで検索"
        enterkeyhint="search"
      />
      <button class="icon-btn search-btn" type="submit" aria-label="検索">
        <AppIcon name="search" />
      </button>
    </form>

    <nav class="nav" aria-label="メインメニュー">
      <NuxtLink to="/me/playlists" class="nav-link">
        <AppIcon name="queue" />
        <span class="nav-label">プレイリスト</span>
      </NuxtLink>
      <template v-if="auth.loaded">
        <NuxtLink v-if="auth.user" to="/me" class="avatar" :aria-label="`${auth.user.displayName ?? 'アカウント'}の設定`">
          <img v-if="auth.user.avatarUrl" :src="auth.user.avatarUrl" alt="" width="32" height="32" referrerpolicy="no-referrer" />
          <span v-else>{{ (auth.user.displayName ?? '?').slice(0, 1) }}</span>
        </NuxtLink>
        <a v-else :href="auth.loginUrl()" class="btn btn-sm">ログイン</a>
      </template>
    </nav>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 12px;
  height: var(--header-h);
  padding: 0 12px;
  background: rgb(255 255 255 / 92%);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-weight: 700;
  text-decoration: none;
}
.search {
  position: relative;
  flex: 1;
  max-width: 520px;
  margin-left: auto;
}
.search-input {
  padding-right: 40px;
  border-radius: 999px;
  background: var(--surface-2);
}
.search-btn {
  position: absolute;
  right: 0;
  top: 0;
}
.nav {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nav-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text);
  padding: 6px 8px;
  border-radius: 999px;
}
.nav-link:hover {
  background: var(--surface-2);
  text-decoration: none;
}
.avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--accent-soft);
  color: var(--accent-strong);
  font-weight: 700;
}
@media (max-width: 640px) {
  .brand-name,
  .nav-label {
    display: none;
  }
}
</style>
