import type { D1Database } from '@cloudflare/workers-types'
import { drizzle } from 'drizzle-orm/d1'
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm'
import * as schema from './schema'

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema })
}

export type Db = ReturnType<typeof createDb>

/**
 * `column IN (SELECT value FROM json_each(?))`。
 * D1 のバインド変数の上限（100 個）を気にせずに多数の ID で絞り込める。
 */
export function inJson(column: SQLWrapper, values: ReadonlyArray<string | number>): SQL {
  return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`
}

/** LIKE のワイルドカードをエスケープする（ESCAPE '\' と組み合わせて使う） */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}
