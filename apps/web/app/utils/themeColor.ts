/**
 * 歌唱者のテーマカラー（任意の #RRGGBB）を、サイトのアクセント色として使えるよう調整する。
 * 文字色として使うため、背景（--surface-2）に対してコントラスト比 4.5:1 以上になるまで
 * ライトでは黒へ、ダークでは白へ少しずつ寄せる。
 */

type Rgb = [number, number, number]

const HEX = /^#[0-9a-fA-F]{6}$/
const MIN_CONTRAST = 4.6

/** main.css の --surface-2（ライト / ダーク） */
const LIGHT_REF: Rgb = [0xfd, 0xf0, 0xf5]
const DARK_REF: Rgb = [0x2c, 0x1e, 0x25]

function parse(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function adjust(color: Rgb, toward: Rgb, ref: Rgb): string {
  for (let t = 0; t <= 1; t += 0.04) {
    const c = mix(color, toward, t)
    if (contrast(c, ref) >= MIN_CONTRAST) return toHex(c)
  }
  return toHex(toward)
}

/** ライト用・ダーク用に調整した色を返す。不正な値なら null */
export function accentPair(hex: string | null | undefined): { light: string; dark: string } | null {
  if (!hex || !HEX.test(hex)) return null
  const rgb = parse(hex)
  return {
    light: adjust(rgb, [0, 0, 0], LIGHT_REF),
    dark: adjust(rgb, [255, 255, 255], DARK_REF),
  }
}
