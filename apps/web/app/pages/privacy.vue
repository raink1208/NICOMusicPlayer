<script setup lang="ts">
useSeoMeta({ title: 'プライバシーポリシー' })
</script>

<template>
  <article class="page prose">
    <h1>プライバシーポリシー</h1>
    <p class="muted">最終更新日: 2026年12月17日</p>

    <h2>1. 取得する情報</h2>
    <p>Google アカウントでログインした場合、次の情報だけを保存します。メールアドレスは保存しません。</p>
    <ul>
      <li>Google アカウントの識別子（sub）</li>
      <li>表示名</li>
      <li>アイコン画像の URL</li>
      <li>作成したプレイリストの内容</li>
    </ul>

    <h2>2. 利用目的</h2>
    <p>ログイン状態の維持と、プレイリストの保存・表示のためだけに利用します。</p>

    <h2>3. Cookie とブラウザの保存領域</h2>
    <ul>
      <li>ログイン状態を保つため、セッション用の Cookie（有効期限 30 日）を使います。</li>
      <li>キュー・再生位置・音量は、お使いのブラウザ（localStorage）にだけ保存し、サーバーには送りません。</li>
    </ul>

    <h2>4. 外部サービス</h2>
    <ul>
      <li>
        動画の再生に YouTube の埋め込みプレイヤーを使います。YouTube（Google）による情報の取り扱いは
        <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google プライバシーポリシー</a>をご覧ください。
      </li>
      <li>アクセス解析に Cloudflare Web Analytics を使います（Cookie を使わない解析です）。</li>
    </ul>

    <h2>5. 第三者への提供</h2>
    <p>法令に基づく場合を除き、取得した情報を第三者に提供しません。</p>

    <h2>6. 削除</h2>
    <p>「アカウント設定」からアカウントを削除すると、保存している情報とプレイリストをすべて削除します。</p>

    <h2>7. お問い合わせ</h2>
    <p>連絡先: contact@nico.fans</p>
    <p>X(旧Twitter): <a href="https://x.com/rain1208_v">rain1208_v</a></p>
  </article>
</template>

<style scoped>
.prose {
  max-width: 760px;
}
.prose h2 {
  margin-top: 28px;
}
</style>
