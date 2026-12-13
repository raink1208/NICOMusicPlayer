<script setup lang="ts">
const toast = useToastStore()
</script>

<template>
  <!-- スマホでは下部のプレイヤーを覆わないよう、画面上部に出す -->
  <div class="toasts" role="status" aria-live="polite">
    <div v-for="t in toast.items" :key="t.id" class="toast" :class="`toast-${t.kind}`">
      <span>{{ t.message }}</span>
      <a v-if="t.action" :href="t.action.href" class="toast-action">{{ t.action.label }}</a>
      <button class="icon-btn icon-btn-sm" type="button" aria-label="閉じる" @click="toast.dismiss(t.id)">
        <AppIcon name="close" :size="16" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  z-index: 60;
  top: calc(var(--header-h) + 8px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(92vw, 420px);
  pointer-events: none;
}
.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 14px;
  border-radius: var(--radius-sm);
  background: var(--toast-bg);
  color: #fff;
  box-shadow: var(--shadow);
  pointer-events: auto;
  font-size: 0.9rem;
}
.toast span {
  flex: 1;
}
.toast-error {
  background: #8a1c12;
}
.toast-success {
  background: #1d5a34;
}
.toast .icon-btn {
  color: #fff;
}
.toast .icon-btn:hover {
  background: rgb(255 255 255 / 15%);
}
.toast-action {
  color: #fff;
  text-decoration: underline;
  font-weight: 600;
}
@media (min-width: 1024px) {
  .toasts {
    left: auto;
    right: calc(var(--dock-w) + 16px);
    transform: none;
  }
}
</style>
