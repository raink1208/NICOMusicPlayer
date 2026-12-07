<script setup lang="ts">
import { MAX_ITEMS_PER_PLAYLIST, type PlaylistSummary } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

const dialog = usePlaylistDialogStore()
const auth = useAuthStore()
const toast = useToastStore()
const { $api } = useNuxtApp()

const playlists = ref<PlaylistSummary[]>([])
const loading = ref(false)
const busy = ref(false)
const newTitle = ref('')
const panel = ref<HTMLElement | null>(null)
let lastFocus: HTMLElement | null = null

async function load() {
  await auth.fetchMe()
  if (!auth.user || dialog.createOnly) return
  loading.value = true
  try {
    playlists.value = await unwrap($api.api.me.playlists.$get())
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    loading.value = false
  }
}

watch(
  () => dialog.isOpen,
  async (open) => {
    if (open) {
      lastFocus = document.activeElement as HTMLElement | null
      newTitle.value = dialog.createOnly ? `キュー ${new Date().toLocaleDateString('ja-JP')}` : ''
      await load()
      await nextTick()
      panel.value?.querySelector<HTMLElement>('input, button')?.focus()
    } else {
      lastFocus?.focus()
    }
  },
)

async function addTo(pl: PlaylistSummary) {
  busy.value = true
  try {
    await unwrap(
      $api.api.playlists[':publicId'].items.$post({
        param: { publicId: pl.publicId },
        json: { performanceIds: dialog.performanceIds },
      }),
    )
    toast.push(`「${pl.title}」に追加しました`, 'success')
    dialog.close()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    busy.value = false
  }
}

async function create() {
  if (!newTitle.value.trim()) return
  busy.value = true
  try {
    const pl = await unwrap(
      $api.api.playlists.$post({
        json: { title: newTitle.value.trim(), performanceIds: dialog.performanceIds.slice(0, MAX_ITEMS_PER_PLAYLIST) },
      }),
    )
    toast.push(`プレイリスト「${pl.title}」を作成しました`, 'success', {
      action: { label: '開く', href: `/playlists/${pl.publicId}` },
    })
    dialog.close()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    busy.value = false
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') dialog.close()
}
</script>

<template>
  <div v-if="dialog.isOpen" class="overlay" @click.self="dialog.close()" @keydown="onKeydown">
    <div ref="panel" class="panel" role="dialog" aria-modal="true" aria-labelledby="pl-dialog-title">
      <div class="panel-head">
        <h2 id="pl-dialog-title">{{ dialog.createOnly ? 'キューをプレイリストとして保存' : 'プレイリストに追加' }}</h2>
        <button class="icon-btn" type="button" aria-label="閉じる" @click="dialog.close()">
          <AppIcon name="close" />
        </button>
      </div>

      <div v-if="!auth.user" class="stack">
        <p>プレイリストを保存するには Google アカウントでログインしてください。</p>
        <a :href="auth.loginUrl()" class="btn btn-primary">Google でログイン</a>
      </div>

      <template v-else>
        <p class="muted small">{{ dialog.performanceIds.length }} 曲</p>
        <div v-if="!dialog.createOnly" class="list">
          <p v-if="loading" class="muted">読み込み中…</p>
          <p v-else-if="playlists.length === 0" class="muted">プレイリストはまだありません</p>
          <button v-for="pl in playlists" :key="pl.publicId" class="list-item" type="button" :disabled="busy" @click="addTo(pl)">
            <span class="list-title">{{ pl.title }}</span>
            <span class="muted small">{{ pl.itemCount }} 曲</span>
          </button>
        </div>
        <form class="create" @submit.prevent="create">
          <label class="field">
            <span>新しいプレイリスト</span>
            <input v-model="newTitle" class="input" maxlength="100" placeholder="プレイリスト名" required />
          </label>
          <button class="btn btn-primary" type="submit" :disabled="busy || !newTitle.trim()">作成して追加</button>
        </form>
      </template>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgb(30 10 20 / 45%);
}
.panel {
  width: min(440px, 100%);
  max-height: 85vh;
  overflow: auto;
  padding: 16px 20px 20px;
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.panel-head h2 {
  margin: 0;
}
.small {
  font-size: 0.85rem;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 16px;
}
.list-item {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.list-item:hover {
  background: var(--surface-2);
}
.list-title {
  font-weight: 600;
}
.create {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
