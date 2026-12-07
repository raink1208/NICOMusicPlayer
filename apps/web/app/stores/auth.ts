import type { User } from '@nico/shared/client'
import { unwrap } from '~/utils/api'

export const useAuthStore = defineStore('auth', () => {
  const nuxtApp = useNuxtApp()
  const user = ref<User | null>(null)
  const loaded = ref(false)
  let pending: Promise<void> | null = null

  function fetchMe(force = false): Promise<void> {
    if (loaded.value && !force) return Promise.resolve()
    if (pending) return pending
    pending = unwrap(nuxtApp.$api.api.me.$get())
      .then((u) => {
        user.value = u
      })
      .catch(() => {
        user.value = null
      })
      .finally(() => {
        loaded.value = true
        pending = null
      })
    return pending
  }

  function loginUrl(returnTo?: string): string {
    const path = returnTo ?? (import.meta.client ? window.location.pathname + window.location.search : '/')
    return `/api/auth/google?returnTo=${encodeURIComponent(path)}`
  }

  async function logout() {
    await unwrap(nuxtApp.$api.api.auth.logout.$post())
    user.value = null
  }

  async function deleteAccount() {
    await unwrap(nuxtApp.$api.api.me.$delete())
    user.value = null
  }

  return { user, loaded, fetchMe, loginUrl, logout, deleteAccount }
})
