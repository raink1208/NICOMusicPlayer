<template>
  <footer class="footer">
    <nav aria-label="フッター" class="row">
      <NuxtLink to="/terms">利用規約</NuxtLink>
      <NuxtLink to="/privacy">プライバシーポリシー</NuxtLink>
    </nav>
    <p class="muted small">
      動画の再生には YouTube の埋め込みプレイヤーを使用しています。各動画の権利は投稿者に帰属します。
    </p>
  </footer>
</template>

<style scoped>
.footer {
  padding: 24px 16px 32px;
  border-top: 1px solid var(--border);
  margin-top: 40px;
  font-size: 0.85rem;
}
.small {
  margin: 8px 0 0;
}
</style>
