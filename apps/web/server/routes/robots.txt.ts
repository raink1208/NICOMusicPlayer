export default defineEventHandler((event) => {
  const site = useRuntimeConfig(event).public.siteUrl.replace(/\/$/, '')
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
  return ['User-agent: *', 'Disallow: /admin', 'Disallow: /api/', 'Disallow: /me', `Sitemap: ${site}/sitemap.xml`, ''].join('\n')
})
