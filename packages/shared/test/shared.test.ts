import { describe, expect, it } from 'vitest'
import {
  buildSearchText,
  extractVideoId,
  formatTime,
  normalizeSearchText,
  parseIsoDuration,
  parseTime,
  performanceSearchQuerySchema,
  setlistSchema,
  splitSearchQuery,
} from '../src'

describe('normalizeSearchText', () => {
  it('全角・半角、ひらがな・カタカナ、大文字・小文字を同一視する', () => {
    expect(normalizeSearchText('ＡＢＣ')).toBe('abc')
    expect(normalizeSearchText('ｶﾀｶﾅ')).toBe('かたかな')
    expect(normalizeSearchText('カタオモイ')).toBe(normalizeSearchText('かたおもい'))
    expect(normalizeSearchText('God Knows...')).toBe('godknows...')
    expect(normalizeSearchText('ヴァ ヽヾ')).toBe('ゔぁゝゞ')
  })

  it('空白を除去する（全角空白を含む）', () => {
    expect(normalizeSearchText(' ふわふわ　時間 ')).toBe('ふわふわ時間')
  })
})

describe('splitSearchQuery', () => {
  it('空白で区切って各語を正規化する', () => {
    expect(splitSearchQuery('  ＥＧＯＩＳＴ　名前 ')).toEqual(['egoist', '名前'])
    expect(splitSearchQuery('   ')).toEqual([])
  })
})

describe('buildSearchText', () => {
  it('null を除いて連結する', () => {
    expect(buildSearchText('カタオモイ', null, 'Aimer')).toBe('かたおもい\u0001aimer')
  })
})

describe('parseTime', () => {
  it('h:mm:ss / m:ss / 秒 の形式を受け付ける', () => {
    expect(parseTime('1:02:34')).toBe(3754)
    expect(parseTime('62:34')).toBe(3754)
    expect(parseTime('3754')).toBe(3754)
    expect(parseTime('00:07:58')).toBe(478)
    expect(parseTime('１:０２:３４')).toBe(3754)
  })

  it('不正な形式は null', () => {
    expect(parseTime('')).toBeNull()
    expect(parseTime('1:60')).toBeNull()
    expect(parseTime('1:60:00')).toBeNull()
    expect(parseTime('abc')).toBeNull()
    expect(parseTime('1:2:3:4')).toBeNull()
  })
})

describe('formatTime', () => {
  it('1時間未満は m:ss、以上は h:mm:ss', () => {
    expect(formatTime(5)).toBe('0:05')
    expect(formatTime(754)).toBe('12:34')
    expect(formatTime(3754)).toBe('1:02:34')
  })
})

describe('extractVideoId', () => {
  it('各種 URL から動画 ID を取り出す', () => {
    expect(extractVideoId('https://www.youtube.com/watch?v=K_okfjcHD2U')).toBe('K_okfjcHD2U')
    expect(extractVideoId('https://youtu.be/K_okfjcHD2U?t=10')).toBe('K_okfjcHD2U')
    expect(extractVideoId('https://www.youtube.com/live/K_okfjcHD2U')).toBe('K_okfjcHD2U')
    expect(extractVideoId('https://youtube.com/shorts/K_okfjcHD2U')).toBe('K_okfjcHD2U')
    expect(extractVideoId('https://m.youtube.com/watch?v=K_okfjcHD2U&list=x')).toBe('K_okfjcHD2U')
    expect(extractVideoId('K_okfjcHD2U')).toBe('K_okfjcHD2U')
  })

  it('取り出せなければ null', () => {
    expect(extractVideoId('https://example.com/watch?v=K_okfjcHD2U')).toBeNull()
    expect(extractVideoId('short')).toBeNull()
  })
})

describe('parseIsoDuration', () => {
  it('ISO 8601 の期間を秒に変換する', () => {
    expect(parseIsoDuration('PT3M45S')).toBe(225)
    expect(parseIsoDuration('PT2H11M51S')).toBe(7911)
    expect(parseIsoDuration('P1DT1S')).toBe(86401)
    expect(parseIsoDuration('P0D')).toBe(0)
    expect(parseIsoDuration('invalid')).toBe(0)
  })
})

describe('schemas', () => {
  it('検索クエリの既定値と配列化', () => {
    const q = performanceSearchQuerySchema.parse({ singer: 'niko', tag: ['1', '2'] })
    expect(q.singer).toEqual(['niko'])
    expect(q.tag).toEqual([1, 2])
    expect(q.sort).toBe('new')
    expect(q.limit).toBe(50)
  })

  it('セトリの行は start < end で、songId と song の一方だけを持つ', () => {
    const ok = setlistSchema.safeParse({
      performances: [{ songId: 1, startSec: 0, endSec: 10, singerIds: [1] }],
    })
    expect(ok.success).toBe(true)
    const bad = setlistSchema.safeParse({
      performances: [{ songId: 1, song: { title: 'x' }, startSec: 10, endSec: 5, singerIds: [1] }],
    })
    expect(bad.success).toBe(false)
  })
})
