<script setup lang="ts">
import { MAX_PLAYLISTS_PER_USER, PLAYLIST_VISIBILITY_LABELS, type PlaylistSummary } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

const auth = useAuthStore()
const toast = useToastStore()
const { $api } = useNuxtApp()

const playlists = ref<PlaylistSummary[]>([])
const loading = ref(true)
const title = ref('')

async function load() {
  await auth.fetchMe()
  if (!auth.user) {
    loading.value = false
    return
  }
  try {
    playlists.value = await unwrap($api.api.me.playlists.$get())
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function create() {
  if (!title.value.trim()) return
  try {
    const pl = await unwrap($api.api.playlists.$post({ json: { title: title.value.trim() } }))
    title.value = ''
    await navigateTo(`/playlists/${pl.publicId}`)
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

useSeoMeta({ title: 'マイプレイリスト', robots: 'noindex' })
</script>

<template>
  <div class="page">
    <h1>マイプレイリスト</h1>

    <p v-if="loading" class="muted">読み込み中…</p>

    <div v-else-if="!auth.user" class="card stack login">
      <p>プレイリストを作るには Google アカウントでログインしてください。ログインしなくても検索・再生・キューは使えます。</p>
      <a :href="auth.loginUrl('/me/playlists')" class="btn btn-primary">Google でログイン</a>
    </div>

    <template v-else>
      <form class="card row create" @submit.prevent="create">
        <label class="field grow">
          <span>新しいプレイリスト（{{ playlists.length }} / {{ MAX_PLAYLISTS_PER_USER }}）</span>
          <input v-model="title" class="input" maxlength="100" placeholder="プレイリスト名" />
        </label>
        <button class="btn btn-primary" type="submit" :disabled="!title.trim()">作成</button>
      </form>

      <ul v-if="playlists.length" class="pl-grid">
        <li v-for="pl in playlists" :key="pl.publicId">
          <NuxtLink :to="`/playlists/${pl.publicId}`" class="pl-card">
            <span class="pl-thumb">
              <img v-if="pl.thumbnailUrl" :src="pl.thumbnailUrl" alt="" width="320" height="180" loading="lazy" />
              <AppIcon v-else name="queue" :size="36" />
            </span>
            <span class="pl-title">{{ pl.title }}</span>
            <span class="muted pl-meta">{{ pl.itemCount }} 曲・{{ PLAYLIST_VISIBILITY_LABELS[pl.visibility] }}</span>
          </NuxtLink>
        </li>
      </ul>
      <p v-else class="empty card">プレイリストはまだありません</p>
    </template>
  </div>
</template>

<style scoped>
.login {
  max-width: 560px;
}
.create {
  align-items: flex-end;
  margin-bottom: 20px;
}
.grow {
  flex: 1;
  min-width: 200px;
}
.pl-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}
.pl-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--text);
}
.pl-thumb {
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  overflow: hidden;
  background: var(--accent-soft);
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
}
.pl-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pl-title {
  font-weight: 600;
}
.pl-meta {
  font-size: 0.8rem;
}
</style>
