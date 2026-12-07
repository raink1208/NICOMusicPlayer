import { fileURLToPath } from 'node:url'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)))
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // wrangler.toml の APP_ORIGIN を本番の値にしても、テストはローカル用の値で動かす
            APP_ORIGIN: 'http://localhost:3000',
            EDGE_CACHE: 'off',
            ADMIN_DEV_BYPASS: 'true',
            YOUTUBE_API_KEY: 'test-youtube-key',
            ACCESS_TEAM_DOMAIN: 'test.cloudflareaccess.com',
            ACCESS_AUD: 'test-aud',
          },
        },
      }),
    ],
    test: {
      include: ['test/**/*.test.ts'],
    },
  }
})
