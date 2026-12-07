<script setup lang="ts">
import { PLAYLIST_VISIBILITY_LABELS, type Performance, type PlaylistVisibility } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

const route = useRoute()
const publicId = computed(() => String(route.params.publicId))
const player = usePlayerStore()
const toast = useToastStore()
const { $api } = useNuxtApp()

const { data: playlist, refresh } = await useApiData(
  () => `playlist:${publicId.value}`,
  (api) => unwrap(api.api.playlists[':publicId'].$get({ param: { publicId: publicId.value } })),
)

const items = ref<Performance[]>([])
watch(
  playlist,
  (p) => {
    items.value = p?.items.slice() ?? []
  },
  { immediate: true },
)
const playable = computed(() => items.value.filter((p) => p.video.status === 'available'))

// ---- 編集（本人のみ） ----
const editing = ref(false)
const form = reactive({ title: '', description: '', visibility: 'private' as PlaylistVisibility })
function startEdit() {
  if (!playlist.value) return
  form.title = playlist.value.title
  form.description = playlist.value.description
  form.visibility = playlist.value.visibility
  editing.value = true
}
async function saveMeta() {
  try {
    await unwrap($api.api.playlists[':publicId'].$patch({ param: { publicId: publicId.value }, json: { ...form } }))
    editing.value = false
    toast.push('保存しました', 'success')
    await refresh()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

async function saveItems(next: Performance[]) {
  const prev = items.value
  items.value = next
  try {
    await unwrap(
      $api.api.playlists[':publicId'].items.$put({
        param: { publicId: publicId.value },
        json: { performanceIds: next.map((p) => p.id) },
      }),
    )
  } catch (err) {
    items.value = prev
    toast.push(errorMessage(err), 'error')
  }
}
function moveItem(from: number, to: number) {
  if (to < 0 || to >= items.value.length) return
  const next = items.value.slice()
  const [it] = next.splice(from, 1)
  next.splice(to, 0, it!)
  saveItems(next)
}
function removeItem(index: number) {
  saveItems(items.value.filter((_, i) => i !== index))
}

async function deletePlaylist() {
  if (!window.confirm('このプレイリストを削除しますか？この操作は取り消せません。')) return
  try {
    await unwrap($api.api.playlists[':publicId'].$delete({ param: { publicId: publicId.value } }))
    toast.push('プレイリストを削除しました', 'success')
    await navigateTo('/me/playlists')
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

async function copyUrl() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    toast.push('URL をコピーしました', 'success')
  } catch {
    toast.push('コピーできませんでした', 'error')
  }
}

useSeoMeta({
  title: () => playlist.value?.title ?? 'プレイリスト',
  ogTitle: () => `${playlist.value?.title ?? ''} | NICOMusicPlayer`,
  description: () => playlist.value?.description || `${playlist.value?.itemCount ?? 0} 曲のプレイリスト`,
  ogImage: () => playlist.value?.thumbnailUrl ?? undefined,
  robots: 'noindex',
})
</script>

<template>
  <div v-if="playlist" class="page">
    <header class="phead">
      <p class="muted eyebrow">
        プレイリスト・{{ PLAYLIST_VISIBILITY_LABELS[playlist.visibility] }}
        <template v-if="!playlist.isOwner && playlist.ownerName">・作成: {{ playlist.ownerName }}</template>
      </p>

      <form v-if="editing" class="card stack" @submit.prevent="saveMeta">
        <label class="field"><span>名前</span><input v-model="form.title" class="input" maxlength="100" required /></label>
        <label class="field"><span>説明</span><textarea v-model="form.description" class="textarea" maxlength="1000" /></label>
        <label class="field">
          <span>公開範囲</span>
          <select v-model="form.visibility" class="select">
            <option value="private">非公開（自分だけが見られる）</option>
            <option value="unlisted">限定公開（URL を知っている人は誰でも見られる）</option>
          </select>
        </label>
        <div class="row">
          <button class="btn btn-primary" type="submit">保存</button>
          <button class="btn" type="button" @click="editing = false">キャンセル</button>
        </div>
      </form>
      <template v-else>
        <h1>{{ playlist.title }}</h1>
        <p v-if="playlist.description" class="desc">{{ playlist.description }}</p>
        <p class="muted">{{ items.length }} 曲</p>
      </template>

      <div class="row">
        <button class="btn btn-primary" type="button" :disabled="!playable.length" @click="player.playList(playable, { shuffle: false })">
          <AppIcon name="play" :size="18" />プレイリストを再生
        </button>
        <button class="btn" type="button" :disabled="!playable.length" @click="player.playList(playable, { shuffle: true })">
          <AppIcon name="shuffle" :size="18" />シャッフル再生
        </button>
        <button v-if="playlist.visibility === 'unlisted'" class="btn" type="button" @click="copyUrl">
          <AppIcon name="link" :size="18" />URL をコピー
        </button>
        <template v-if="playlist.isOwner && !editing">
          <button class="btn" type="button" @click="startEdit"><AppIcon name="edit" :size="16" />編集</button>
          <button class="btn btn-danger" type="button" @click="deletePlaylist"><AppIcon name="trash" :size="16" />削除</button>
        </template>
      </div>
    </header>

    <section class="section">
      <template v-if="items.length">
        <ol v-if="playlist.isOwner" class="owner-list">
          <li v-for="(p, i) in items" :key="`${p.id}-${i}`" class="owner-item">
            <PerformanceList :items="[p]" />
            <div class="owner-actions">
              <button class="icon-btn icon-btn-sm" type="button" aria-label="上へ移動" :disabled="i === 0" @click="moveItem(i, i - 1)">
                <AppIcon name="up" :size="16" />
              </button>
              <button
                class="icon-btn icon-btn-sm"
                type="button"
                aria-label="下へ移動"
                :disabled="i === items.length - 1"
                @click="moveItem(i, i + 1)"
              >
                <AppIcon name="down" :size="16" />
              </button>
              <button class="icon-btn icon-btn-sm" type="button" aria-label="プレイリストから削除" @click="removeItem(i)">
                <AppIcon name="trash" :size="16" />
              </button>
            </div>
          </li>
        </ol>
        <PerformanceList v-else :items="items" numbered />
      </template>
      <p v-else class="empty card">まだ曲がありません。検索結果の「プレイリストに追加」から追加できます。</p>
    </section>
  </div>
</template>

<style scoped>
.eyebrow {
  margin: 0 0 4px;
  font-size: 0.85rem;
}
.desc {
  white-space: pre-wrap;
  margin: 0 0 8px;
}
.phead p.muted {
  margin: 0 0 12px;
}
.owner-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.owner-item {
  display: flex;
  align-items: center;
  gap: 4px;
}
.owner-item > :first-child {
  flex: 1;
  min-width: 0;
}
.owner-actions {
  display: flex;
  flex-direction: column;
}
</style>
