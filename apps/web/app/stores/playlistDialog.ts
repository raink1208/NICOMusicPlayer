/** 「プレイリストに追加」ダイアログの状態 */
export const usePlaylistDialogStore = defineStore('playlistDialog', () => {
  const isOpen = ref(false)
  const performanceIds = ref<number[]>([])
  /** true のとき「新しいプレイリストとして保存」（キューの保存） */
  const createOnly = ref(false)

  function open(ids: number[], options: { createOnly?: boolean } = {}) {
    performanceIds.value = ids
    createOnly.value = options.createOnly ?? false
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  return { isOpen, performanceIds, createOnly, open, close }
})
