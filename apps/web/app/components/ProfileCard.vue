<script setup lang="ts">
import type { Singer, SiteStats } from '@nico/shared/client'
import type { IconName } from '~/components/AppIcon.vue'

/** トップページのプロフィール（名前・外部リンク・歌枠数・楽曲数） */
defineProps<{ singer: Singer; stats: SiteStats | null }>()

const { profile } = useAppConfig()

/** URL が設定されているリンクだけを出す（URL は app.config.ts で設定する） */
const links = computed(() =>
  (
    [
      { key: 'youtube', label: 'YouTube チャンネル', href: profile.youtubeUrl, icon: 'youtube' },
      { key: 'official', label: '公式サイト', href: profile.officialSiteUrl, icon: 'globe' },
    ] satisfies Array<{ key: string; label: string; href: string; icon: IconName }>
  ).filter((l) => l.href),
)

const formatCount = (n: number) => n.toLocaleString('ja-JP')
</script>

<template>
  <section class="profile" aria-labelledby="profile-name">
    <div class="profile-grid" :style="singer.themeColor ? { '--brand': singer.themeColor } : undefined">
      <div class="profile-avatar">
        <img v-if="singer.iconUrl" :src="singer.iconUrl" alt="" width="96" height="96" />
        <span v-else aria-hidden="true">{{ singer.name.slice(0, 1) }}</span>
      </div>

      <div class="profile-info">
        <div class="profile-name">
          <h1 id="profile-name">{{ singer.name }}</h1>
          <p v-if="singer.nameKana" class="muted">{{ singer.nameKana }}</p>
        </div>
        <ul v-if="links.length" class="profile-links">
          <li v-for="l in links" :key="l.key">
            <a :href="l.href" class="btn profile-link" target="_blank" rel="noopener">
              <AppIcon :name="l.icon" :size="18" class="profile-link-icon" />
              <span class="profile-link-label">{{ l.label }}</span>
              <AppIcon name="external" :size="14" class="muted" />
              <span class="visually-hidden">（新しいタブで開きます）</span>
            </a>
          </li>
        </ul>
      </div>

      <dl v-if="stats" class="profile-stats">
        <div class="stat">
          <dt><AppIcon name="mic" :size="16" class="stat-icon" />歌枠</dt>
          <dd>
            <span class="stat-num">{{ formatCount(stats.utawakuCount) }}</span><span class="stat-unit">本</span>
          </dd>
        </div>
        <div class="stat">
          <dt><AppIcon name="musicNote" :size="16" class="stat-icon" />楽曲</dt>
          <dd>
            <span class="stat-num">{{ formatCount(stats.songCount) }}</span><span class="stat-unit">曲</span>
          </dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<style scoped>
/* 置き場所の幅に合わせて組み替える（PC はプレイヤー列の分だけ本文が狭くなるため、画面幅ではなく自分の幅で判定する） */
.profile {
  container-type: inline-size;
}

/* 標準（中くらいの幅）: アイコン＋名前・リンク、その下に集計 */
.profile-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    'avatar info'
    'stats stats';
  align-items: center;
  gap: 16px 20px;
  padding: 20px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow);
}

.profile-avatar {
  grid-area: avatar;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-soft);
  color: var(--accent-strong);
  font-size: 2rem;
  font-weight: 700;
  border: 3px solid var(--brand, var(--accent));
}
.profile-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile-info {
  grid-area: info;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.profile-name h1 {
  margin: 0;
  font-size: 1.75rem;
  line-height: 1.25;
}
.profile-name p {
  margin: 2px 0 0;
  font-size: 0.85rem;
}

.profile-links {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.profile-link {
  min-height: 40px;
  font-weight: 600;
}
.profile-link-icon {
  color: var(--accent);
}

.profile-stats {
  grid-area: stats;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 14px 0;
  background: var(--surface-2);
  border-radius: var(--radius);
}
.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 0 24px;
}
.stat + .stat {
  border-left: 1px solid var(--border);
}
.stat dt {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--muted);
}
.stat-icon {
  color: var(--accent);
}
.stat dd {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}
.stat-num {
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.stat-unit {
  font-size: 0.85rem;
  color: var(--muted);
}

/* 広い: アイコン | 名前・リンク | 集計 の 1 行 */
@container (min-width: 800px) {
  .profile-grid {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'avatar info stats';
    gap: 24px;
    padding: 24px;
  }
}

/* 狭い（スマホ）: 名前 → 集計 → リンク（押しやすい縦並び） */
@container (max-width: 479.98px) {
  .profile-grid {
    grid-template-areas:
      'avatar name'
      'stats stats'
      'links links';
    gap: 16px 14px;
    padding: 16px;
  }
  .profile-avatar {
    width: 64px;
    height: 64px;
    font-size: 1.4rem;
  }
  .profile-info {
    display: contents;
  }
  .profile-name {
    grid-area: name;
  }
  .profile-name h1 {
    font-size: 1.4rem;
  }
  .profile-links {
    grid-area: links;
    flex-direction: column;
  }
  .profile-link {
    width: 100%;
    min-height: 44px;
    justify-content: flex-start;
  }
  .profile-link-label {
    flex: 1;
  }
  .stat {
    padding: 0 18px;
  }
  .stat-num {
    font-size: 1.7rem;
  }
}
</style>
