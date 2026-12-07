export type ToastKind = 'info' | 'success' | 'error'

export interface Toast {
  id: number
  message: string
  kind: ToastKind
  action?: { label: string; href: string }
}

let seq = 0

export const useToastStore = defineStore('toast', () => {
  const items = ref<Toast[]>([])

  function dismiss(id: number) {
    items.value = items.value.filter((t) => t.id !== id)
  }

  function push(message: string, kind: ToastKind = 'info', options: { timeout?: number; action?: Toast['action'] } = {}) {
    const id = ++seq
    items.value = [...items.value.slice(-3), { id, message, kind, action: options.action }]
    if (import.meta.client) {
      window.setTimeout(() => dismiss(id), options.timeout ?? (kind === 'error' ? 6000 : 3500))
    }
    return id
  }

  return { items, push, dismiss }
})
