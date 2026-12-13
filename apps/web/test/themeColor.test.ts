import { describe, expect, it } from 'vitest'
import { accentPair, contrast } from '~/utils/themeColor'

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}
const LIGHT_BG = rgb('#fdf0f5')
const DARK_BG = rgb('#2c1e25')

describe('accentPair', () => {
  it('不正な値は null', () => {
    expect(accentPair(null)).toBeNull()
    expect(accentPair('')).toBeNull()
    expect(accentPair('red')).toBeNull()
    expect(accentPair('#fff')).toBeNull()
  })

  it.each(['#ffff00', '#b3195a', '#2f6fdb', '#000000', '#ffffff', '#88ddff'])('%s はどちらの背景でも 4.5:1 以上', (hex) => {
    const pair = accentPair(hex)!
    expect(contrast(rgb(pair.light), LIGHT_BG)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(rgb(pair.dark), DARK_BG)).toBeGreaterThanOrEqual(4.5)
  })

  it('もともと十分なコントラストの色は変えない', () => {
    expect(accentPair('#b3195a')!.light).toBe('#b3195a')
  })
})
