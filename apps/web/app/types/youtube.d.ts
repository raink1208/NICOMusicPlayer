// YouTube IFrame Player API の最小限の型定義
// https://developers.google.com/youtube/iframe_api_reference

export interface YTPlayer {
  loadVideoById(args: { videoId: string; startSeconds?: number; endSeconds?: number }): void
  cueVideoById(args: { videoId: string; startSeconds?: number; endSeconds?: number }): void
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getPlayerState(): number
  getVideoData(): { video_id?: string }
  setVolume(volume: number): void
  getVolume(): number
  mute(): void
  unMute(): void
  destroy(): void
  /** 非公式。字幕モジュール（'captions' / 'cc'）の読み込みを解除して字幕を消す */
  unloadModule?(name: string): void
}

export interface YTPlayerEvent<T = unknown> {
  target: YTPlayer
  data: T
}

export interface YTNamespace {
  Player: new (
    el: HTMLElement | string,
    options: {
      width?: string | number
      height?: string | number
      videoId?: string
      host?: string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: (e: YTPlayerEvent) => void
        onStateChange?: (e: YTPlayerEvent<number>) => void
        onError?: (e: YTPlayerEvent<number>) => void
      }
    },
  ) => YTPlayer
  PlayerState: {
    UNSTARTED: -1
    ENDED: 0
    PLAYING: 1
    PAUSED: 2
    BUFFERING: 3
    CUED: 5
  }
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}
