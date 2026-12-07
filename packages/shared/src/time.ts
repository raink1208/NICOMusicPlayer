/**
 * `1:02:34` / `62:34` / `3754` 形式の時刻を秒に変換する。不正な形式なら null。
 */
export function parseTime(input: string): number | null {
  const text = input.normalize('NFKC').trim()
  if (text === '') return null
  if (/^\d+$/.test(text)) return Number(text)

  const parts = text.split(':')
  if (parts.length < 2 || parts.length > 3) return null
  if (!parts.every((p) => /^\d+$/.test(p))) return null
  const nums = parts.map(Number)

  if (nums.length === 2) {
    const [m, s] = nums as [number, number]
    if (s >= 60) return null
    return m * 60 + s
  }
  const [h, m, s] = nums as [number, number, number]
  if (m >= 60 || s >= 60) return null
  return h * 3600 + m * 60 + s
}

/** 秒を `h:mm:ss`（1時間未満は `m:ss`）に整形する。 */
export function formatTime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const ss = String(s).padStart(2, '0')
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`
  return `${m}:${ss}`
}
