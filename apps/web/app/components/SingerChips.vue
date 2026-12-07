<script setup lang="ts">
import type { SingerSummary } from '@nico/shared/client'

const props = withDefaults(defineProps<{ singers: SingerSummary[]; showMain?: boolean }>(), { showMain: false })
const shown = computed(() => (props.showMain ? props.singers : props.singers.filter((s) => !s.isMain)))
const isCollab = computed(() => props.singers.length > 1)
</script>

<template>
  <span class="chips">
    <span v-if="isCollab" class="badge badge-accent">コラボ</span>
    <NuxtLink
      v-for="s in shown"
      :key="s.id"
      :to="`/singers/${s.slug}`"
      class="chip"
      :style="s.themeColor ? { '--chip': s.themeColor } : undefined"
      >{{ s.name }}</NuxtLink
    >
  </span>
</template>

<style scoped>
.chips {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  line-height: 20px;
  border-radius: 999px;
  font-size: 0.75rem;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
}
.chip::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--chip, var(--muted));
}
</style>
