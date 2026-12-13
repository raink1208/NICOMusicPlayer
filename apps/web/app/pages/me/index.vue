<script setup lang="ts">
import { errorMessage } from '~/utils/api'

const auth = useAuthStore()
const toast = useToastStore()
onMounted(() => auth.fetchMe())

async function logout() {
  try {
    await auth.logout()
    toast.push('ログアウトしました', 'success')
    await navigateTo('/')
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

async function deleteAccount() {
  if (!window.confirm('アカウントを削除しますか？プレイリストもすべて削除され、元に戻せません。')) return
  try {
    await auth.deleteAccount()
    toast.push('アカウントを削除しました', 'success')
    await navigateTo('/')
  } catch (err) {
    toast.push(errorMessage(err), 'error')
  }
}

useSeoMeta({ title: 'アカウント設定', robots: 'noindex' })
</script>

<template>
  <div class="page narrow">
    <h1>アカウント設定</h1>
    <p v-if="!auth.loaded" class="muted">読み込み中…</p>
    <div v-else-if="!auth.user" class="card stack">
      <p>ログインしていません。</p>
      <a :href="auth.loginUrl('/me')" class="btn btn-primary">Google でログイン</a>
    </div>
    <template v-else>
      <div class="card row user">
        <img v-if="auth.user.avatarUrl" :src="auth.user.avatarUrl" alt="" width="48" height="48" referrerpolicy="no-referrer" />
        <div>
          <strong>{{ auth.user.displayName ?? '名前未設定' }}</strong>
          <p class="muted small">Google アカウントでログイン中（メールアドレスは保存していません）</p>
        </div>
      </div>
      <div class="section stack">
        <div class="row">
          <NuxtLink to="/me/playlists" class="btn">マイプレイリスト</NuxtLink>
          <button class="btn" type="button" @click="logout">ログアウト</button>
        </div>
        <div class="card danger-zone">
          <h2>アカウントの削除</h2>
          <p class="muted">アカウントと、作成したプレイリストをすべて削除します。</p>
          <button class="btn btn-danger" type="button" @click="deleteAccount">アカウントを削除</button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.narrow {
  max-width: 640px;
}
.user img {
  border-radius: 50%;
}
.small {
  margin: 0;
  font-size: 0.85rem;
}
.danger-zone {
  border-color: var(--danger-border);
}
</style>
