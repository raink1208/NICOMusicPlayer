import type { D1Database } from '@cloudflare/workers-types'
import type { Db } from './db/client'
import type { UserRow } from './db/schema'

export interface Bindings {
  DB: D1Database
  /** フロントエンドのオリジン（本番: https://music.nico.fans） */
  APP_ORIGIN: string
  /** `on` のとき公開 GET をエッジでキャッシュする */
  EDGE_CACHE?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  YOUTUBE_API_KEY?: string
  /** 例: myteam.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  /** ローカル開発専用。`true` で管理 API の JWT 検証を省略する（.dev.vars でのみ設定すること） */
  ADMIN_DEV_BYPASS?: string
}

export interface Variables {
  db: Db
  user: UserRow | null
  adminEmail: string | null
}

export interface AppEnv {
  Bindings: Bindings
  Variables: Variables
}
