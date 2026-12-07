/**
 * 検索語の正規化。登録時（search_text 列の生成）とクエリ時の両方で同じ関数を使う。
 * - NFKC 正規化（全角英数 → 半角、半角カナ → 全角カナ など）
 * - 小文字化
 * - カタカナ → ひらがな
 * - 空白の除去
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶヽヾ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '')
}

/** 検索クエリを空白で区切り、各語を正規化する（AND 検索に使う）。 */
export function splitSearchQuery(query: string): string[] {
  return query
    .normalize('NFKC')
    .split(/\s+/)
    .map(normalizeSearchText)
    .filter((token) => token.length > 0)
}

/** 複数のフィールドを連結して search_text を作る。 */
export function buildSearchText(...fields: Array<string | null | undefined>): string {
  return fields
    .filter((f): f is string => typeof f === 'string' && f.length > 0)
    .map(normalizeSearchText)
    .join('\u0001')
}
