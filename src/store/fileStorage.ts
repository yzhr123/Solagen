import { createJSONStorage } from 'zustand/middleware'

/**
 * Create a zustand persist storage adapter that writes to a JSON file
 * via Electron IPC instead of localStorage.
 *
 * File-based storage survives Chromium LevelDB corruption / resets,
 * which is a common cause of data loss in Electron development.
 */
export function createFileStorage(name: string) {
  const api = window.electronAPI
  if (!api?.readStoreState || !api?.writeStoreState) {
    // Fallback to in-memory when Electron API is unavailable
    // (e.g. running in browser for testing)
    const mem = new Map<string, string>()
    return createJSONStorage(() => ({
      getItem: async (key: string) => mem.get(key) ?? null,
      setItem: async (key: string, value: string) => { mem.set(key, value) },
      removeItem: async (key: string) => { mem.delete(key) },
    }))
  }

  return createJSONStorage(() => ({
    getItem: async () => api.readStoreState(name),
    setItem: async (_key, value) => { api.writeStoreState(name, value) },
    removeItem: async () => { api.writeStoreState(name, null) },
  }))
}
