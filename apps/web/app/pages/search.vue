<script setup lang="ts">
import { SEARCH_SORT_LABELS, VIDEO_KIND_LABELS, type Performance, type SearchSort, type VideoKind } from '@nico/shared/client'
import { errorMessage, unwrap } from '~/utils/api'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const toast = useToastStore()
const { $api } = useNuxtApp()

const str = (v: unknown) => (typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '')
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' ? [v] : [])

/** URL のクエリ → API のクエリ（検索条件は URL に反映し、共有・ブラウザバックに対応する） */
const apiQuery = computed(() => {
  const q = route.query
  const query: Record<string, string | string[]> = {}
  if (str(q.q)) query.q = str(q.q)
  if (list(q.singer).length) query.singer = list(q.singer)
  if (list(q.tag).length) query.tag = list(q.tag)
  for (const k of ['collab', 'channel', 'kind', 'from', 'to', 'sort'] as const) if (str(q[k])) query[k] = str(q[k])
  return query
})

const form = reactive({
  q: '',
  singer: [] as string[],
  collab: '',
  channel: '',
  kind: '',
  tag: [] as string[],
  from: '',
  to: '',
  sort: 'new' as SearchSort,
})
function syncForm() {
  const q = route.query
  form.q = str(q.q)
  form.singer = list(q.singer)
  form.collab = str(q.collab)
  form.channel = str(q.channel)
  form.kind = str(q.kind)
  form.tag = list(q.tag)
  form.from = str(q.from)
  form.to = str(q.to)
  form.sort = (str(q.sort) || 'new') as SearchSort
}
syncForm()
watch(() => route.query, syncForm)

const [{ data: singers }, { data: tags }, { data: page }] = await Promise.all([
  useApiData('singers', (api) => unwrap(api.api.singers.$get())),
  useApiData('tags', (api) => unwrap(api.api.tags.$get())),
  useApiData(
    () => `search:${JSON.stringify(apiQuery.value)}`,
    (api) => unwrap(api.api.performances.$get({ query: apiQuery.value })),
    { fatal: false },
  ),
])

const partners = computed(() => singers.value?.filter((s) => !s.isMain) ?? [])
const extra = ref<Performance[]>([])
const cursor = ref<string | null>(null)
watch(
  page,
  (p) => {
    extra.value = []
    cursor.value = p?.nextCursor ?? null
  },
  { immediate: true },
)
const items = computed(() => [...(page.value?.items ?? []), ...extra.value])

const loadingMore = ref(false)
async function loadMore() {
  if (!cursor.value) return
  loadingMore.value = true
  try {
    const next = await unwrap($api.api.performances.$get({ query: { ...apiQuery.value, cursor: cursor.value } }))
    extra.value = [...extra.value, ...next.items]
    cursor.value = next.nextCursor
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    loadingMore.value = false
  }
}

function apply() {
  const query: Record<string, string | string[]> = {}
  if (form.q.trim()) query.q = form.q.trim()
  if (form.singer.length) query.singer = form.singer
  if (form.tag.length) query.tag = form.tag
  for (const k of ['collab', 'channel', 'kind', 'from', 'to'] as const) if (form[k]) query[k] = form[k]
  if (form.sort !== 'new') query.sort = form.sort
  router.push({ path: '/search', query })
}

function reset() {
  router.push({ path: '/search', query: form.q ? { q: form.q } : {} })
}

const playing = ref(false)
async function playAll(shuffle: boolean) {
  playing.value = true
  try {
    const all = cursor.value ? await fetchAllPerformances($api, apiQuery.value) : items.value
    player.playList(
      all.filter((p) => p.video.status === 'available'),
      { shuffle },
    )
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  } finally {
    playing.value = false
  }
}

const hasFilters = computed(() => Object.keys(apiQuery.value).some((k) => k !== 'q' && k !== 'sort'))
const filtersOpen = ref(hasFilters.value)

useSeoMeta({
  title: () => (form.q ? `「${form.q}」の検索結果` : '歌唱を探す'),
  robots: 'noindex',
})
</script>

<template>
  <div class="page">
    <h1>{{ str(route.query.q) ? `「${str(route.query.q)}」の検索結果` : '歌唱を探す' }}</h1>

    <form class="card search-form" @submit.prevent="apply">
      <div class="row search-main">
        <label class="field grow">
          <span>キーワード（曲名・読み・アーティスト・動画タイトル）</span>
          <input v-model="form.q" class="input" type="search" placeholder="例: カタオモイ" />
        </label>
        <label class="field">
          <span>並び順</span>
          <select v-model="form.sort" class="select">
            <option v-for="(label, key) in SEARCH_SORT_LABELS" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <button class="btn btn-primary" type="submit">検索</button>
      </div>

      <button class="btn btn-sm toggle" type="button" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
        <AppIcon :name="filtersOpen ? 'expandLess' : 'expandMore'" :size="16" />絞り込み
      </button>

      <div v-show="filtersOpen" class="filters">
        <fieldset class="fs">
          <legend>ソロ / コラボ</legend>
          <label><input v-model="form.collab" type="radio" value="" /> すべて</label>
          <label><input v-model="form.collab" type="radio" value="solo" /> ソロ</label>
          <label><input v-model="form.collab" type="radio" value="collab" /> コラボ</label>
        </fieldset>
        <fieldset class="fs">
          <legend>チャンネル</legend>
          <label><input v-model="form.channel" type="radio" value="" /> すべて</label>
          <label><input v-model="form.channel" type="radio" value="own" /> 本人</label>
          <label><input v-model="form.channel" type="radio" value="other" /> 他チャンネル</label>
        </fieldset>
        <fieldset class="fs">
          <legend>動画の種類</legend>
          <label><input v-model="form.kind" type="radio" value="" /> すべて</label>
          <label v-for="(label, key) in VIDEO_KIND_LABELS" :key="key">
            <input v-model="form.kind" type="radio" :value="key as VideoKind" /> {{ label }}
          </label>
        </fieldset>
        <fieldset v-if="partners.length" class="fs">
          <legend>コラボ相手（いずれかを含む）</legend>
          <label v-for="s in partners" :key="s.id"><input v-model="form.singer" type="checkbox" :value="s.slug" /> {{ s.name }}</label>
        </fieldset>
        <fieldset v-if="tags?.length" class="fs">
          <legend>タグ（いずれかを含む）</legend>
          <label v-for="t in tags" :key="t.id"><input v-model="form.tag" type="checkbox" :value="String(t.id)" /> {{ t.name }}</label>
        </fieldset>
        <fieldset class="fs">
          <legend>公開日</legend>
          <label class="date"><input v-model="form.from" class="input" type="date" aria-label="公開日（から）" /></label>
          <span>〜</span>
          <label class="date"><input v-model="form.to" class="input" type="date" aria-label="公開日（まで）" /></label>
        </fieldset>
        <div class="row">
          <button class="btn btn-primary" type="submit">この条件で検索</button>
          <button class="btn" type="button" @click="reset">条件をクリア</button>
        </div>
      </div>
    </form>

    <div class="section-head results-head">
      <p class="muted" aria-live="polite">
        {{ items.length }} 件<template v-if="cursor">以上</template>
      </p>
      <div class="row">
        <button class="btn btn-primary" type="button" :disabled="!items.length || playing" @click="playAll(false)">
          <AppIcon name="play" :size="18" />すべて再生
        </button>
        <button class="btn" type="button" :disabled="!items.length || playing" @click="playAll(true)">
          <AppIcon name="shuffle" :size="18" />シャッフル再生
        </button>
      </div>
    </div>

    <PerformanceList v-if="items.length" :items="items" />
    <p v-else class="empty card">条件に合う歌唱が見つかりませんでした</p>

    <div v-if="cursor" class="more">
      <button class="btn" type="button" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '読み込み中…' : 'さらに読み込む' }}</button>
    </div>
  </div>
</template>

<style scoped>
.search-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.search-main {
  align-items: flex-end;
}
.grow {
  flex: 1;
  min-width: 220px;
}
.toggle {
  align-self: flex-start;
}
.filters {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.fs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.fs legend {
  padding: 0 4px;
  font-size: 0.85rem;
  color: var(--muted);
}
.fs label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}
.date {
  width: 170px;
}
.results-head {
  margin-top: 20px;
}
.results-head p {
  margin: 0;
}
.more {
  display: flex;
  justify-content: center;
  margin-top: 16px;
}
</style>
