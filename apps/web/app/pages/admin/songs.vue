<script setup lang="ts">
import type { Song } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '楽曲・タグ' })

const { $api } = useNuxtApp()
const toast = useToastStore()

type SongRow = Song & { performanceCount: number }
type TagRow = { id: number; name: string; songCount: number }

const q = ref('')
const songs = ref<SongRow[]>([])
const tags = ref<TagRow[]>([])

async function loadSongs() {
  try {
    songs.value = await unwrap($api.api.admin.songs.$get({ query: { q: q.value || undefined, limit: '200' } }))
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
async function loadTags() {
  try {
    tags.value = await unwrap($api.api.admin.tags.$get())
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
onMounted(() => Promise.all([loadSongs(), loadTags()]))

// ---- 楽曲の編集 ----
const editing = ref<number | null>(null)
const form = reactive({ title: '', titleKana: '', artist: '', artistKana: '', tagIds: [] as number[] })
function startEdit(s: SongRow) {
  editing.value = s.id
  Object.assign(form, {
    title: s.title,
    titleKana: s.titleKana ?? '',
    artist: s.artist,
    artistKana: s.artistKana ?? '',
    tagIds: s.tags.map((t) => t.id),
  })
}
async function saveSong() {
  if (editing.value === null) return
  try {
    await unwrap($api.api.admin.songs[':id'].$patch({ param: { id: String(editing.value) }, json: { ...form } }))
    editing.value = null
    toast.push('保存しました', 'success')
    await Promise.all([loadSongs(), loadTags()])
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
async function removeSong(s: SongRow) {
  if (!window.confirm(`「${s.title}」を削除しますか？`)) return
  try {
    await unwrap($api.api.admin.songs[':id'].$delete({ param: { id: String(s.id) } }))
    toast.push('削除しました', 'success')
    await loadSongs()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

// ---- 統合（表記ゆれの解消） ----
const merging = ref<SongRow | null>(null)
const mergeQuery = ref('')
const mergeCandidates = ref<SongRow[]>([])
async function searchMerge() {
  try {
    const res = await unwrap($api.api.admin.songs.$get({ query: { q: mergeQuery.value || undefined, limit: '20' } }))
    mergeCandidates.value = res.filter((s) => s.id !== merging.value?.id)
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
function startMerge(s: SongRow) {
  merging.value = s
  mergeQuery.value = s.title
  searchMerge()
}
async function doMerge(into: SongRow) {
  const from = merging.value
  if (!from) return
  if (!window.confirm(`「${from.title} / ${from.artist}」を「${into.title} / ${into.artist}」に統合しますか？\n歌唱 ${from.performanceCount} 件の参照を付け替え、「${from.title}」は削除されます。`)) return
  try {
    await unwrap($api.api.admin.songs[':id'].merge.$post({ param: { id: String(from.id) }, json: { intoId: into.id } }))
    toast.push('統合しました', 'success')
    merging.value = null
    await loadSongs()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

// ---- タグ ----
const newTag = ref('')
async function createTag() {
  if (!newTag.value.trim()) return
  try {
    await unwrap($api.api.admin.tags.$post({ json: { name: newTag.value.trim() } }))
    newTag.value = ''
    await loadTags()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
async function renameTag(t: TagRow) {
  const name = window.prompt('タグの名前', t.name)?.trim()
  if (!name || name === t.name) return
  try {
    await unwrap($api.api.admin.tags[':id'].$patch({ param: { id: String(t.id) }, json: { name } }))
    await Promise.all([loadTags(), loadSongs()])
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
async function removeTag(t: TagRow) {
  if (!window.confirm(`タグ「${t.name}」を削除しますか？（${t.songCount} 曲から外れます）`)) return
  try {
    await unwrap($api.api.admin.tags[':id'].$delete({ param: { id: String(t.id) } }))
    await Promise.all([loadTags(), loadSongs()])
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
</script>

<template>
  <div class="stack">
    <h1>楽曲・タグ</h1>

    <section class="card stack">
      <h2>タグ</h2>
      <div class="row">
        <span v-for="t in tags" :key="t.id" class="tag">
          #{{ t.name }} <span class="muted">{{ t.songCount }}</span>
          <button class="icon-btn icon-btn-sm" type="button" :aria-label="`${t.name} の名前を変更`" @click="renameTag(t)">
            <AppIcon name="edit" :size="14" />
          </button>
          <button class="icon-btn icon-btn-sm" type="button" :aria-label="`${t.name} を削除`" @click="removeTag(t)">
            <AppIcon name="close" :size="14" />
          </button>
        </span>
        <span v-if="!tags.length" class="muted">タグはまだありません</span>
      </div>
      <form class="row" @submit.prevent="createTag">
        <input v-model="newTag" class="input tag-input" placeholder="新しいタグ（例: アニソン）" maxlength="50" aria-label="新しいタグ" />
        <button class="btn btn-sm" type="submit">追加</button>
      </form>
    </section>

    <section class="card stack">
      <div class="section-head">
        <h2>楽曲 <span class="muted">{{ songs.length }} 件</span></h2>
      </div>
      <form class="row" @submit.prevent="loadSongs">
        <input v-model="q" class="input grow" type="search" placeholder="曲名・読み・アーティストで検索" aria-label="楽曲を検索" />
        <button class="btn" type="submit">検索</button>
      </form>

      <div v-if="merging" class="merge card">
        <p>
          <strong>「{{ merging.title }}<template v-if="merging.artist"> / {{ merging.artist }}</template>」</strong>
          をどの楽曲に統合しますか？
        </p>
        <form class="row" @submit.prevent="searchMerge">
          <input v-model="mergeQuery" class="input grow" type="search" aria-label="統合先を検索" />
          <button class="btn btn-sm" type="submit">検索</button>
          <button class="btn btn-sm" type="button" @click="merging = null">キャンセル</button>
        </form>
        <ul class="merge-list">
          <li v-for="c in mergeCandidates" :key="c.id">
            <button class="btn btn-sm" type="button" @click="doMerge(c)">統合先にする</button>
            {{ c.title }} <span class="muted">{{ c.artist }}（歌唱 {{ c.performanceCount }}）</span>
          </li>
        </ul>
      </div>

      <table class="table">
        <thead>
          <tr>
            <th>曲名</th>
            <th>原曲アーティスト</th>
            <th>タグ</th>
            <th>歌唱</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="s in songs" :key="s.id">
            <tr v-if="editing === s.id">
              <td colspan="5">
                <form class="stack" @submit.prevent="saveSong">
                  <div class="grid-form">
                    <label class="field"><span>曲名</span><input v-model="form.title" class="input" required /></label>
                    <label class="field"><span>曲名の読み</span><input v-model="form.titleKana" class="input" /></label>
                    <label class="field"><span>原曲アーティスト</span><input v-model="form.artist" class="input" /></label>
                    <label class="field"><span>アーティストの読み</span><input v-model="form.artistKana" class="input" /></label>
                  </div>
                  <fieldset class="row tag-fs">
                    <legend class="muted">タグ</legend>
                    <label v-for="t in tags" :key="t.id"><input v-model="form.tagIds" type="checkbox" :value="t.id" /> {{ t.name }}</label>
                  </fieldset>
                  <div class="row">
                    <button class="btn btn-primary btn-sm" type="submit">保存</button>
                    <button class="btn btn-sm" type="button" @click="editing = null">キャンセル</button>
                  </div>
                </form>
              </td>
            </tr>
            <tr v-else>
              <td>
                <NuxtLink :to="`/songs/${s.id}`">{{ s.title }}</NuxtLink>
                <div v-if="s.titleKana" class="muted small">{{ s.titleKana }}</div>
              </td>
              <td>
                {{ s.artist || '—' }}
                <div v-if="s.artistKana" class="muted small">{{ s.artistKana }}</div>
              </td>
              <td>
                <span v-for="t in s.tags" :key="t.id" class="badge badge-accent">#{{ t.name }}</span>
              </td>
              <td>{{ s.performanceCount }}</td>
              <td class="actions">
                <button class="btn btn-sm" type="button" @click="startEdit(s)">編集</button>
                <button class="btn btn-sm" type="button" @click="startMerge(s)">統合</button>
                <button class="btn btn-sm btn-danger" type="button" :disabled="s.performanceCount > 0" @click="removeSong(s)">削除</button>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.grow {
  flex: 1;
  min-width: 200px;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 2px 0 10px;
  border-radius: 999px;
  background: var(--accent-soft);
}
.tag-input {
  width: 260px;
}
.tag-fs {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 12px;
  margin: 0;
}
.small {
  font-size: 0.8rem;
}
.actions {
  text-align: right;
  white-space: nowrap;
}
.merge {
  background: var(--surface-2);
}
.merge p {
  margin: 0 0 8px;
}
.merge-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
