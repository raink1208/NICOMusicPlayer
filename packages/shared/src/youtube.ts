const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

/** YouTube の URL または動画 ID から動画 ID を取り出す。取り出せなければ null。 */
export function extractVideoId(input: string): string | null {
  const text = input.trim()
  if (VIDEO_ID_RE.test(text)) return text

  let url: URL
  try {
    url = new URL(text.startsWith('http') ? text : `https://${text}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '')
  let candidate: string | null = null

  if (host === 'youtu.be') {
    candidate = url.pathname.split('/')[1] ?? null
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v')
    } else {
      const m = url.pathname.match(/^\/(?:live|shorts|embed|v)\/([^/?#]+)/)
      candidate = m?.[1] ?? null
    }
  }
  return candidate && VIDEO_ID_RE.test(candidate) ? candidate : null
}

/** ISO 8601 の期間（例: `PT1H2M3S`, `P1DT2H`）を秒に変換する。 */
export function parseIsoDuration(iso: string): number {
  const m = iso.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/)
  if (!m) return 0
  const [, w, d, h, min, s] = m
  return (
    Number(w ?? 0) * 604800 +
    Number(d ?? 0) * 86400 +
    Number(h ?? 0) * 3600 +
    Number(min ?? 0) * 60 +
    Math.floor(Number(s ?? 0))
  )
}

export function youtubeWatchUrl(videoId: string, startSec?: number): string {
  const t = startSec && startSec > 0 ? `&t=${startSec}s` : ''
  return `https://www.youtube.com/watch?v=${videoId}${t}`
}
