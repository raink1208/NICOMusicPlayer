<script setup lang="ts">
import type { Singer } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '歌唱者管理' })

const { $api } = useNuxtApp()
const toast = useToastStore()

const singers = ref<Singer[]>([])
async function load() {
  try {
    singers.value = await unwrap($api.api.admin.singers.$get())
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
onMounted(load)

const emptyForm = () => ({
  name: '',
  nameKana: '',
  slug: '',
  youtubeChannelId: '',
  iconUrl: '',
  themeColor: '',
  sortOrder: 0,
})
const form = reactive(emptyForm())
const editingId = ref<number | null>(null)
const formOpen = ref(false)
const busy = ref(false)

function openNew() {
  Object.assign(form, emptyForm(), { sortOrder: singers.value.length })
  editingId.value = null
  formOpen.value = true
}

function openEdit(s: Singer) {
  Object.assign(form, {
    name: s.name,
    nameKana: s.nameKana ?? '',
    slug: s.slug,
    youtubeChannelId: s.youtubeChannelId ?? '',
    iconUrl: s.iconUrl ?? '',
    themeColor: s.themeColor ?? '',
    sortOrder: s.sortOrder,
  })
  editingId.value = s.id
  formOpen.value = true
}

async function save() {
  busy.value = true
  try {
    const json = { ...form, sortOrder: Number(form.sortOrder) || 0 }
    if (editingId.value === null) {
      await unwrap($api.api.admin.singers.$post({ json }))
      toast.push('歌唱者を登録しました', 'success')
    } else {
      await unwrap($api.api.admin.singers[':id'].$patch({ param: { id: String(editingId.value) }, json }))
      toast.push('保存しました', 'success')
    }
    formOpen.value = false
    await load()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    busy.value = false
  }
}

async function remove(s: Singer) {
  if (!window.confirm(`「${s.name}」を削除しますか？`)) return
  try {
    await unwrap($api.api.admin.singers[':id'].$delete({ param: { id: String(s.id) } }))
    toast.push('削除しました', 'success')
    await load()
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
</script>

<template>
  <div class="stack">
    <div class="section-head">
      <h1>歌唱者</h1>
      <button class="btn btn-primary" type="button" @click="openNew"><AppIcon name="add" :size="18" />歌唱者を追加</button>
    </div>

    <form v-if="formOpen" class="card stack" @submit.prevent="save">
      <h2>{{ editingId === null ? '歌唱者を追加' : '歌唱者を編集' }}</h2>
      <div class="grid-form">
        <label class="field"><span>名前 *</span><input v-model="form.name" class="input" required maxlength="100" /></label>
        <label class="field"><span>読み</span><input v-model="form.nameKana" class="input" maxlength="100" /></label>
        <label class="field">
          <span>スラッグ（URL 用・半角英小文字）*</span>
          <input v-model="form.slug" class="input" required pattern="[a-z0-9][a-z0-9-]*" maxlength="64" />
        </label>
        <label class="field">
          <span>YouTube チャンネル ID</span>
          <input v-model="form.youtubeChannelId" class="input" placeholder="UC で始まる 24 文字" maxlength="24" />
        </label>
        <label class="field"><span>アイコン URL</span><input v-model="form.iconUrl" class="input" type="url" /></label>
        <label class="field">
          <span>テーマカラー</span>
          <span class="row">
            <input
              type="color"
              :value="form.themeColor || '#b3195a'"
              aria-label="テーマカラーを選ぶ"
              @input="form.themeColor = ($event.target as HTMLInputElement).value"
            />
            <input v-model="form.themeColor" class="input color-text" placeholder="#RRGGBB" maxlength="7" />
          </span>
        </label>
        <label class="field"><span>表示順</span><input v-model.number="form.sortOrder" class="input" type="number" /></label>
      </div>
      <p class="muted small">
        チャンネル ID を登録すると、そのチャンネルの動画を登録したときに「チャンネルの持ち主」として自動で選ばれます。
        判決にこのチャンネル ID は「本人チャンネル / 他チャンネル」の判定に使います。
      </p>
      <div class="row">
        <button class="btn btn-primary" type="submit" :disabled="busy">保存</button>
        <button class="btn" type="button" @click="formOpen = false">キャンセル</button>
      </div>
    </form>

    <table class="table card">
      <thead>
        <tr>
          <th>名前</th>
          <th>スラッグ</th>
          <th>チャンネル ID</th>
          <th>表示順</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="s in singers" :key="s.id">
          <td>
            <span class="swatch" :style="{ background: s.themeColor ?? 'var(--border)' }" aria-hidden="true" />
            <strong>{{ s.name }}</strong>
            <span v-if="s.isMain" class="badge badge-accent">メイン</span>
            <div v-if="s.nameKana" class="muted small">{{ s.nameKana }}</div>
          </td>
          <td><NuxtLink :to="`/singers/${s.slug}`">{{ s.slug }}</NuxtLink></td>
          <td class="mono">{{ s.youtubeChannelId ?? '未登録' }}</td>
          <td>{{ s.sortOrder }}</td>
          <td class="actions">
            <button class="btn btn-sm" type="button" @click="openEdit(s)">編集</button>
            <button v-if="!s.isMain" class="btn btn-sm btn-danger" type="button" @click="remove(s)">削除</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.small {
  font-size: 0.8rem;
}
.swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 6px;
}
.mono {
  font-family: ui-monospace, monospace;
  font-size: 0.8rem;
}
.actions {
  text-align: right;
  white-space: nowrap;
}
.color-text {
  width: 110px;
}
</style>
