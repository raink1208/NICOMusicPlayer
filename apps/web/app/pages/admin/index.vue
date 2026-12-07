<script setup lang="ts">
import { VIDEO_STATUS_LABELS, type Video } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '管理' })

const { $api } = useNuxtApp()
const toast = useToastStore()

const me = ref<{ email: string | null } | null>(null)
const accessError = ref<string | null>(null)
const unavailable = ref<Video[]>([])
const checking = ref(false)

async function load() {
  try {
    me.value = await unwrap($api.api.admin.$get())
    unavailable.value = await unwrap($api.api.admin.videos.unavailable.$get())
  } catch (err) {
    accessError.value = errorMessage(err)
  }
}
onMounted(load)

async function checkNow() {
  checking.value = true
  try {
    const res = await unwrap($api.api.admin.videos.check.$post())
    toast.push(`${res.checked} 本を確認しました（状態が変わった動画: ${res.changed.length} 本）`, 'success')
    unavailable.value = await unwrap($api.api.admin.videos.unavailable.$get())
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    checking.value = false
  }
}
</script>

<template>
  <div class="stack">
    <h1>管理ダッシュボード</h1>
    <p v-if="accessError" class="card error">{{ accessError }}</p>
    <p v-else-if="me" class="muted">ログイン中: {{ me.email ?? '（不明）' }}</p>

    <div class="tiles">
      <NuxtLink to="/admin/videos" class="card tile">
        <strong>動画・セトリ</strong>
        <span class="muted">YouTube の URL から動画を登録し、セトリを編集する</span>
      </NuxtLink>
      <NuxtLink to="/admin/singers" class="card tile">
        <strong>歌唱者</strong>
        <span class="muted">判決にこ・コラボ相手の登録と編集</span>
      </NuxtLink>
      <NuxtLink to="/admin/songs" class="card tile">
        <strong>楽曲・タグ</strong>
        <span class="muted">表記ゆれの統合、タグ付け</span>
      </NuxtLink>
    </div>

    <section class="card">
      <div class="section-head">
        <h2>再生不可の動画 <span class="muted">{{ unavailable.length }} 本</span></h2>
        <button class="btn" type="button" :disabled="checking" @click="checkNow">
          {{ checking ? '確認中…' : '公開状態を今すぐチェック' }}
        </button>
      </div>
      <p class="muted small">
        毎日 03:00（日本時間）に自動で確認します。非公開・削除・埋め込み無効になった動画は、公開側で「再生不可」と表示され、再生対象から外れます。
      </p>
      <table v-if="unavailable.length" class="table">
        <thead>
          <tr>
            <th>動画</th>
            <th>状態</th>
            <th>最終確認</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in unavailable" :key="v.id">
            <td><NuxtLink :to="`/admin/videos/${v.id}`">{{ v.title }}</NuxtLink></td>
            <td><span class="badge badge-danger">{{ VIDEO_STATUS_LABELS[v.status] }}</span></td>
            <td class="muted">{{ v.lastCheckedAt ? new Date(v.lastCheckedAt).toLocaleString('ja-JP') : '-' }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="empty">再生不可の動画はありません</p>
    </section>
  </div>
</template>

<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--text);
}
.small {
  font-size: 0.85rem;
}
.error {
  color: var(--danger);
}
</style>
