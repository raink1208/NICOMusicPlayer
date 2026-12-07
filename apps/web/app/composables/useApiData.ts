import type { AsyncDataOptions } from '#app'
import { SEARCH_PAGE_SIZE, type Performance, type PerformancePage } from '@nico/shared/client'
import { ApiFetchError, type ApiClient } from '~/utils/api'

/**
 * useAsyncData の薄いラッパー。API のエラーを HTTP ステータス付きの NuxtError に変換し、
 * ページ描画時に 404 などのエラーページを出せるようにする。
 */
export async function useApiData<T>(
  key: string | (() => string),
  fetcher: (api: ApiClient) => Promise<T>,
  options: AsyncDataOptions<T> & { fatal?: boolean } = {},
) {
  const { $api } = useNuxtApp()
  const { fatal = true, ...rest } = options
  const result = await useAsyncData<T>(
    key,
    async () => {
      try {
        return await fetcher($api)
      } catch (err) {
        if (err instanceof ApiFetchError) {
          throw createError({ statusCode: err.status, statusMessage: err.message })
        }
        throw err
      }
    },
    rest,
  )
  if (fatal && result.error.value) {
    const e = result.error.value as { statusCode?: number; statusMessage?: string; message?: string }
    throw createError({ statusCode: e.statusCode ?? 500, statusMessage: e.statusMessage ?? e.message, fatal: true })
  }
  return result
}

/** 検索条件に合う歌唱を、最大 max 件まで全ページ取得する（「すべて再生」用） */
export async function fetchAllPerformances(
  api: ApiClient,
  query: Record<string, string | string[] | undefined>,
  max = 500,
): Promise<Performance[]> {
  const items: Performance[] = []
  let cursor: string | undefined
  do {
    const res = await api.api.performances.$get({ query: { ...query, cursor, limit: String(SEARCH_PAGE_SIZE) } })
    if (!res.ok) break
    const page = (await res.json()) as PerformancePage
    items.push(...page.items)
    cursor = page.nextCursor ?? undefined
  } while (cursor && items.length < max)
  return items.slice(0, max)
}
