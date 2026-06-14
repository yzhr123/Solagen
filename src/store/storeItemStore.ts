import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createFileStorage } from './fileStorage'

export interface StoreItem {
  id: string
  name: string
  description: string
  path: string
  icon: string
  category: string
  color: string  // '' | 'green' | 'orange' | 'red'
  createdAt: number
  lastUsedAt?: number
}

interface StoreItemStore {
  items: Record<string, StoreItem>
  addItem: (item: Omit<StoreItem, 'id' | 'createdAt' | 'lastUsedAt'>) => string
  updateItem: (id: string, patch: Partial<StoreItem>) => void
  deleteItem: (id: string) => void
  touchItem: (id: string) => void
  getItems: () => StoreItem[]
}

export const useStoreItemStore = create<StoreItemStore>()(
  persist(
    (set, get) => ({
      items: {},

      addItem: (item) => {
        const id = `store_${Date.now()}`
        const entry: StoreItem = { ...item, id, createdAt: Date.now() }
        set((s) => ({ items: { ...s.items, [id]: entry } }))
        return id
      },

      updateItem: (id, patch) => {
        set((s) => {
          const existing = s.items[id]
          if (!existing) return s
          return { items: { ...s.items, [id]: { ...existing, ...patch } } }
        })
      },

      deleteItem: (id) => {
        set((s) => {
          const rest = { ...s.items }
          delete rest[id]
          return { items: rest }
        })
      },

      touchItem: (id) => {
        set((s) => {
          const existing = s.items[id]
          if (!existing) return s
          return { items: { ...s.items, [id]: { ...existing, lastUsedAt: Date.now() } } }
        })
      },

      getItems: () => Object.values(get().items).sort((a, b) => {
        const aTime = a.lastUsedAt || a.createdAt
        const bTime = b.lastUsedAt || b.createdAt
        return bTime - aTime
      }),
    }),
    { name: 'solagen-store-items', storage: createFileStorage('solagen-store-items') },
  ),
)
