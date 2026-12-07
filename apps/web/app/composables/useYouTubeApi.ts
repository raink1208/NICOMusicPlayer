import type { YTNamespace } from '~/types/youtube'

let loading: Promise<YTNamespace> | null = null

/** YouTube IFrame Player API のスクリプトを一度だけ読み込む */
export function loadYouTubeApi(): Promise<YTNamespace> {
  if (import.meta.server) return Promise.reject(new Error('client only'))
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (loading) return loading

  loading = new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      if (window.YT) resolve(window.YT)
    }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = () => {
      loading = null
      reject(new Error('YouTube のプレイヤーを読み込めませんでした'))
    }
    document.head.appendChild(script)
  })
  return loading
}
