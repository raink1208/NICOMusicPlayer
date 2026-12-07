<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)
useSeoMeta({ title: notFound.value ? 'ページが見つかりません' : 'エラー', robots: 'noindex' })
</script>

<template>
  <NuxtLayout>
    <div class="page err">
      <p class="code">{{ error.statusCode }}</p>
      <h1>{{ notFound ? 'ページが見つかりません' : 'エラーが発生しました' }}</h1>
      <p class="muted">{{ notFound ? '削除されたか、URL が間違っている可能性があります。' : error.statusMessage || error.message }}</p>
      <button class="btn btn-primary" type="button" @click="clearError({ redirect: '/' })">トップへ戻る</button>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.err {
  text-align: center;
  padding-top: 60px;
}
.code {
  font-size: 3rem;
  font-weight: 700;
  color: var(--accent);
  margin: 0;
}
</style>
