// Nuxt の自動インポートを最小限だけ再現する（ストアの単体テスト用）
import { defineStore } from 'pinia'
import { computed, nextTick, reactive, ref, watch } from 'vue'

Object.assign(globalThis, { defineStore, ref, computed, watch, reactive, nextTick })

const g = globalThis as unknown as Record<string, unknown>
g.window = globalThis
g.addEventListener ??= () => {}
g.removeEventListener ??= () => {}
g.location ??= { origin: 'http://localhost:3000' }
