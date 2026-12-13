// CSP: 埋め込みプレイヤー（frame-src）は YouTube に限定する
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com https://static.cloudflareinsights.com",
  'frame-src https://www.youtube.com',
  "img-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' https://cloudflareinsights.com",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ')

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  modules: ['@pinia/nuxt'],
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'ja' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#fff7fa', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#170f13', media: '(prefers-color-scheme: dark)' },
        { name: 'color-scheme', content: 'light dark' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  runtimeConfig: {
    /** SSR で Service Binding（API）が使えないとき（ローカル開発）の API の場所。NUXT_API_BASE で上書き */
    apiBase: 'http://localhost:8787',
    public: {
      siteName: 'NICOMusicPlayer',
      /** 本番のオリジン（OGP・sitemap 用）。NUXT_PUBLIC_SITE_URL で上書き */
      siteUrl: 'http://localhost:3000',
      /** Cloudflare Web Analytics のトークン。NUXT_PUBLIC_CF_BEACON_TOKEN */
      cfBeaconToken: '',
    },
  },

  routeRules: {
    // 管理画面は Cloudflare Access で保護し、ブラウザ側だけで描画する
    '/admin/**': { ssr: false },
    '/me/**': { ssr: false },
  },

  $production: {
    routeRules: {
      '/**': {
        headers: {
          'Content-Security-Policy': csp,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
      },
    },
  },

  nitro: {
    preset: 'cloudflare_module',
    cloudflare: {
      deployConfig: false,
      nodeCompat: true,
    },
    // ローカル開発では /api を wrangler dev（API Worker）へ転送する
    devProxy: {
      '/api': { target: 'http://localhost:8787/api', changeOrigin: false },
    },
  },

  typescript: {
    strict: true,
  },
})
