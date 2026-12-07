<script setup lang="ts">
import {
  VIDEO_KIND_LABELS,
  VIDEO_STATUS_LABELS,
  formatTime,
  type Singer,
  type Video,
  type VideoKind,
  type VideoStatus,
  type YouTubeVideoInfo,
} from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: '動画・セトリ' })

const { $api } = useNuxtApp()
const toast = useToastStore()

const singers = ref<Singer[]>([])

// ---- 登録（A-02） ----
interface Lookup {
  info: YouTubeVideoInfo
  status: VideoStatus
  isOwnChannel: boolean
  ownerSingerId: number | null
  alreadyRegistered: boolean
  suggestedSongTitle: string
}
const input = ref('')
const lookup = ref<Lookup | null>(null)
const reg = reactive({ kind: 'utawaku' as VideoKind, ownerSingerId: null as number | null, songTitle: '', songArtist: '' })
const busy = ref(false)

function guessKind(title: string): VideoKind {
  if (/歌枠|singing\s*stream|karaoke/i.test(title)) return 'utawaku'
  if (/歌ってみた|cover/i.test(title)) return 'cover'
  return 'other'
}

async function doLookup() {
  if (!input.value.trim()) return
  busy.value = true
  lookup.value = null
  try {
    const res = await unwrap($api.api.admin.videos.lookup.$post({ json: { input: input.value } }))
    lookup.value = res
    reg.kind = guessKind(res.info.title)
    reg.ownerSingerId = res.ownerSingerId
    reg.songTitle = res.suggestedSongTitle
    reg.songArtist = ''
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    busy.value = false
  }
}

async function register() {
  if (!lookup.value) return
  busy.value = true
  try {
    const video = await unwrap(
      $api.api.admin.videos.$post({
        json: {
          input: lookup.value.info.id,
          kind: reg.kind,
          ownerSingerId: reg.ownerSingerId,
          song: reg.kind === 'cover' && reg.songTitle.trim() ? { title: reg.songTitle.trim(), artist: reg.songArtist.trim() } : undefined,
        },
      }),
    )
    toast.push('動画を登録しました', 'success')
    input.value = ''
    lookup.value = null
    await navigateTo(`/admin/videos/${video.id}`)
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    busy.value = false
  }
}

// ---- 一覧 ----
const filter = reactive({ q: '', kind: '' as VideoKind | '', status: '' as VideoStatus | '', page: 1 })
const list = ref<{ items: Array<Video & { performanceCount: number }>; total: number; pageSize: number } | null>(null)

async function loadList() {
  try {
    list.value = await unwrap(
      $api.api.admin.videos.$get({
        query: {
          q: filter.q || undefined,
          kind: filter.kind || undefined,
          status: filter.status || undefined,
          page: String(filter.page),
        },
      }),
    )
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}
const pages = computed(() => (list.value ? Math.max(1, Math.ceil(list.value.total / list.value.pageSize)) : 1))
function search() {
  filter.page = 1
  loadList()
}
function goPage(p: number) {
  filter.page = p
  loadList()
}

onMounted(async () => {
  try {
    singers.value = await unwrap($api.api.admin.singers.$get())
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
  await loadList()
})
</script>

<template>
  <div class="stack">
    <h1>動画・セトリ</h1>

    <section class="card stack">
      <h2>動画を登録</h2>
      <form class="row" @submit.prevent="doLookup">
        <label class="field grow">
          <span>YouTube の URL または動画 ID</span>
          <input v-model="input" class="input" placeholder="https://www.youtube.com/watch?v=..." />
        </label>
        <button class="btn btn-primary lookup-btn" type="submit" :disabled="busy || !input.trim()">情報を取得</button>
      </form>

      <div v-if="lookup" class="preview">
        <img :src="lookup.info.thumbnailUrl ?? ''" alt="" width="240" height="135" />
        <div class="stack preview-body">
          <div>
            <strong>{{ lookup.info.title }}</strong>
            <p class="muted small">
              {{ lookup.info.channelTitle }}（{{ lookup.isOwnChannel ? '本人チャンネル' : '他チャンネル' }}）・
              {{ new Date(lookup.info.publishedAt).toLocaleString('ja-JP') }}・{{ formatTime(lookup.info.durationSec) }}
            </p>
            <p v-if="lookup.alreadyRegistered" class="warn">この動画はすでに登録されています。</p>
            <p v-if="lookup.status === 'embed_disabled'" class="warn">埋め込みが無効なため、このサイトでは再生できません。</p>
            <p v-else-if="lookup.status !== 'available'" class="warn">{{ VIDEO_STATUS_LABELS[lookup.status] }}</p>
          </div>
          <div class="grid-form">
            <label class="field">
              <span>種別</span>
              <select v-model="reg.kind" class="select">
                <option v-for="(label, key) in VIDEO_KIND_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
            </label>
            <label class="field">
              <span>チャンネルの持ち主</span>
              <select v-model="reg.ownerSingerId" class="select">
                <option :value="null">（未登録の配信者）</option>
                <option v-for="s in singers" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </label>
            <template v-if="reg.kind === 'cover'">
              <label class="field"><span>曲名（歌ってみた）</span><input v-model="reg.songTitle" class="input" /></label>
              <label class="field"><span>原曲アーティスト</span><input v-model="reg.songArtist" class="input" /></label>
            </template>
          </div>
          <p v-if="reg.kind === 'cover'" class="muted small">歌ってみたは、動画全体（0 秒〜長さ）を区間とする歌唱を 1 件自動で作ります。</p>
          <div class="row">
            <button class="btn btn-primary" type="button" :disabled="busy || lookup.alreadyRegistered" @click="register">登録してセトリを編集</button>
            <button class="btn" type="button" @click="lookup = null">キャンセル</button>
          </div>
        </div>
      </div>
    </section>

    <section class="card stack">
      <div class="section-head">
        <h2>登録済みの動画 <span v-if="list" class="muted">{{ list.total }} 本</span></h2>
      </div>
      <form class="row" @submit.prevent="search">
        <input v-model="filter.q" class="input grow" type="search" placeholder="動画タイトルで検索" aria-label="動画タイトルで検索" />
        <select v-model="filter.kind" class="select narrow" aria-label="種別" @change="search">
          <option value="">すべての種別</option>
          <option v-for="(label, key) in VIDEO_KIND_LABELS" :key="key" :value="key">{{ label }}</option>
        </select>
        <select v-model="filter.status" class="select narrow" aria-label="状態" @change="search">
          <option value="">すべての状態</option>
          <option v-for="(label, key) in VIDEO_STATUS_LABELS" :key="key" :value="key">{{ label }}</option>
        </select>
        <button class="btn" type="submit">検索</button>
      </form>

      <table v-if="list?.items.length" class="table">
        <thead>
          <tr>
            <th></th>
            <th>タイトル</th>
            <th>種別</th>
            <th>曲数</th>
            <th>公開日</th>
            <th>状態</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in list.items" :key="v.id">
            <td><img :src="v.thumbnailUrl ?? ''" alt="" width="96" height="54" class="thumb" loading="lazy" /></td>
            <td>
              <NuxtLink :to="`/admin/videos/${v.id}`">{{ v.title }}</NuxtLink>
              <div class="muted small">{{ v.channelTitle }}<template v-if="!v.isOwnChannel">（他チャンネル）</template></div>
            </td>
            <td>{{ VIDEO_KIND_LABELS[v.kind] }}</td>
            <td>{{ v.performanceCount }}</td>
            <td class="nowrap">{{ new Date(v.publishedAt).toLocaleDateString('ja-JP') }}</td>
            <td>
              <span class="badge" :class="{ 'badge-danger': v.status !== 'available' }">{{ VIDEO_STATUS_LABELS[v.status] }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="empty">動画はありません</p>

      <div v-if="pages > 1" class="row pager">
        <button class="btn btn-sm" type="button" :disabled="filter.page <= 1" @click="goPage(filter.page - 1)">前へ</button>
        <span>{{ filter.page }} / {{ pages }}</span>
        <button class="btn btn-sm" type="button" :disabled="filter.page >= pages" @click="goPage(filter.page + 1)">次へ</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.grow {
  flex: 1;
  min-width: 240px;
}
.narrow {
  width: auto;
}
.lookup-btn {
  align-self: flex-end;
}
.preview {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}
.preview img {
  border-radius: 8px;
  width: 240px;
}
.preview-body {
  flex: 1;
}
.small {
  font-size: 0.8rem;
  margin: 2px 0;
}
.warn {
  color: var(--danger);
  font-weight: 600;
  margin: 4px 0;
}
.thumb {
  border-radius: 4px;
  width: 96px;
  height: 54px;
  object-fit: cover;
}
.nowrap {
  white-space: nowrap;
}
.pager {
  justify-content: center;
}
@media (max-width: 720px) {
  .preview {
    flex-direction: column;
  }
}
</style>
