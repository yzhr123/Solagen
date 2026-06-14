import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ApiConfig } from '../types'
import { DEFAULT_API_CONFIG } from '../types'

interface ApiConfigStore extends ApiConfig {
  setBaseUrl: (url: string) => void
  setApiKey: (key: string) => void
  setModel: (model: string) => void
  /** Merge and persist partial config */
  update: (partial: Partial<ApiConfig>) => void
  /** Reset to defaults */
  reset: () => void
}

export const useApiConfigStore = create<ApiConfigStore>()(
  persist(
    (set) => ({
      ...DEFAULT_API_CONFIG,

      setBaseUrl: (baseUrl) => set({ baseUrl }),
      setApiKey: (apiKey) => set({ apiKey }),
      setModel: (model) => set({ model }),
      update: (partial) => set(partial),
      reset: () => set(DEFAULT_API_CONFIG),
    }),
    {
      name: 'solagen-api-config',
    },
  ),
)
