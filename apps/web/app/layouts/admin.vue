<script setup lang="ts">
useHead({ meta: [{ name: 'robots', content: 'noindex' }] })

const links = [
  { to: '/admin', label: 'ダッシュボード', exact: true },
  { to: '/admin/videos', label: '動画・セトリ' },
  { to: '/admin/singers', label: '歌唱者' },
  { to: '/admin/songs', label: '楽曲・タグ' },
]
const route = useRoute()
const isActive = (to: string, exact?: boolean) => (exact ? route.path === to : route.path.startsWith(to))
</script>

<template>
  <div class="admin">
    <header class="admin-header">
      <NuxtLink to="/admin" class="admin-brand">NICOMusicPlayer 管理</NuxtLink>
      <nav aria-label="管理メニュー" class="admin-nav">
        <NuxtLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          :aria-current="isActive(l.to, l.exact) ? 'page' : undefined"
          >{{ l.label }}</NuxtLink
        >
      </nav>
      <NuxtLink to="/" class="btn btn-sm">公開サイトへ</NuxtLink>
    </header>
    <main class="admin-main">
      <slot />
    </main>
    <ToastHost />
  </div>
</template>

<style scoped>
.admin-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}
.admin-brand {
  font-weight: 700;
  color: var(--text);
}
.admin-nav {
  display: flex;
  gap: 4px;
  flex: 1;
  flex-wrap: wrap;
}
.admin-nav a {
  padding: 6px 12px;
  border-radius: 999px;
  color: var(--text);
}
.admin-nav a[aria-current='page'] {
  background: var(--accent-soft);
  color: var(--accent-strong);
  font-weight: 600;
}
.admin-main {
  padding: 20px 16px 60px;
  max-width: 1280px;
  margin: 0 auto;
}
</style>
