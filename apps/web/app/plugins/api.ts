import { createApiClient } from '~/utils/api'

interface ServiceBinding {
  fetch: (request: Request) => Promise<Response>
}

/**
 * API クライアント（Hono RPC）。
 * - ブラウザ: 同一オリジンの /api を呼ぶ
 * - SSR: 本番は Service Binding（env.API）、ローカルは runtimeConfig.apiBase を呼ぶ。Cookie を引き継ぐ
 */
export default defineNuxtPlugin(() => {
  if (import.meta.client) {
    return { provide: { api: createApiClient(window.location.origin) } }
  }

  const config = useRuntimeConfig()
  const event = useRequestEvent()
  const cookie = useRequestHeaders(['cookie']).cookie
  const origin = useRequestURL().origin
  const binding = (event?.context as { cloudflare?: { env?: { API?: ServiceBinding } } } | undefined)?.cloudflare
    ?.env?.API

  const serverFetch: typeof fetch = async (input, init) => {
    const req = new Request(input, init)
    const headers = new Headers(req.headers)
    if (cookie) headers.set('cookie', cookie)
    const url = new URL(req.url)
    if (binding) {
      return binding.fetch(new Request(url, { method: req.method, headers, body: req.body }))
    }
    const target = new URL(url.pathname + url.search, config.apiBase)
    return fetch(target, { method: req.method, headers, body: req.body })
  }

  return { provide: { api: createApiClient(origin, serverFetch) } }
})
