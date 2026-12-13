<script setup lang="ts">
import { accentPair } from '~/utils/themeColor'

const player = usePlayerStore()

/** 再生中の曲の歌唱者の色をサイト全体のアクセント色にする（コラボ相手の色を優先） */
const singerAccent = computed(() => {
  const singers = player.current?.performance.singers ?? []
  const s = singers.find((x) => !x.isMain && x.themeColor) ?? singers.find((x) => x.themeColor)
  return accentPair(s?.themeColor)
})
const singerStyle = computed(() =>
  singerAccent.value ? { '--singer-l': singerAccent.value.light, '--singer-d': singerAccent.value.dark } : undefined,
)
</script>

<template>
  <div
    class="layout"
    :class="{ 'has-queue': player.queue.length > 0, 'has-singer-color': !!singerAccent }"
    :style="singerStyle"
  >
    <a class="skip-link" href="#main">本文へ移動</a>
    <AppHeader />
    <div class="layout-body">
      <main id="main" class="layout-main">
        <slot />
        <AppFooter />
      </main>
      <!-- プレイヤーは共通レイアウトに常駐させ、ページを移動しても iframe を作り直さない -->
      <div class="layout-dock">
        <ClientOnly>
          <PlayerDock />
        </ClientOnly>
      </div>
    </div>
    <ToastHost />
    <ClientOnly>
      <PlaylistDialog />
    </ClientOnly>
  </div>
</template>

<style scoped>
.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 100;
  padding: 8px 12px;
  background: var(--surface);
}
.skip-link:focus {
  left: 8px;
  top: 8px;
}

.layout-main {
  min-width: 0;
}

/* スマホ・タブレット: 下部のミニプレイヤーの分だけ余白を空ける */
@media (max-width: 1023.98px) {
  .has-queue .layout-main {
    padding-bottom: 300px;
  }
}

/* PC: 右側にプレイヤーとキューを常に表示する2カラム */
@media (min-width: 1024px) {
  .layout-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--dock-w);
    align-items: start;
  }
  .layout-dock {
    position: sticky;
    top: var(--header-h);
    height: calc(100vh - var(--header-h));
    border-left: 1px solid var(--border);
    background: var(--surface);
  }
}
</style>
