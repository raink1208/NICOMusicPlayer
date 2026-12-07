interface SitemapData {
  singers: Array<{ slug: string; updatedAt: string }>
  songs: Array<{ id: number; updatedAt: string }>
  videos: Array<{ id: string; updatedAt: string }>
}

interface ServiceBinding {
  fetch: (request: Request) => Promise<Response>
}

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)

/** 歌唱者・楽曲・動画のページを列挙した sitemap.xml */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const site = config.public.siteUrl.replace(/\/$/, '')
  const binding = (event.context as { cloudflare?: { env?: { API?: ServiceBinding } } }).cloudflare?.env?.API

  const url = `${site}/api/sitemap`
  const res = binding
    ? await binding.fetch(new Request(url))
    : await fetch(new URL('/api/sitemap', config.apiBase))
  if (!res.ok) throw createError({ statusCode: 502, statusMessage: 'sitemap の生成に失敗しました' })
  const data = (await res.json()) as SitemapData

  const entries: Array<[string, string?]> = [
    ['/'],
    ['/search'],
    ...data.singers.map((s): [string, string] => [`/singers/${encodeURIComponent(s.slug)}`, s.updatedAt]),
    ...data.songs.map((s): [string, string] => [`/songs/${s.id}`, s.updatedAt]),
    ...data.videos.map((v): [string, string] => [`/videos/${encodeURIComponent(v.id)}`, v.updatedAt]),
  ]

  const body = entries
    .map(
      ([path, lastmod]) =>
        `  <url><loc>${escapeXml(site + path)}</loc>${lastmod ? `<lastmod>${escapeXml(lastmod.slice(0, 10))}</lastmod>` : ''}</url>`,
    )
    .join('\n')

  setResponseHeaders(event, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
})
