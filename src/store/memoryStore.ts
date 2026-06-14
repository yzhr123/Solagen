import { create } from 'zustand'
import { loadAllMemories, saveMemoryFile, deleteMemoryFile, type MemoryFile } from '../services/fileStorage'

export type MemoryCategory = 'preference' | 'fact' | 'context' | 'other'

export interface MemoryEntry {
  id: string
  content: string
  category: MemoryCategory
  createdAt: number
  updatedAt: number
}

interface MemoryStore {
  memories: Record<string, MemoryEntry>
  hydrated: boolean

  hydrate: () => Promise<void>
  addMemory: (content: string, category: MemoryCategory) => string
  updateMemory: (id: string, content: string, category: MemoryCategory) => void
  deleteMemory: (id: string) => void
  getAllMemories: () => MemoryEntry[]
  searchMemories: (query: string) => MemoryEntry[]
}

let memCounter = 0
function makeMemId(): string {
  return `mem_${++memCounter}_${Date.now()}`
}

function sortByNewest(entries: MemoryEntry[]): MemoryEntry[] {
  return entries.sort((a, b) => b.createdAt - a.createdAt)
}

async function syncSave(entry: MemoryEntry): Promise<void> {
  if (!window.electronAPI) return
  try {
    await saveMemoryFile(entry)
  } catch (err) {
    console.error('[memoryStore] save failed', err)
  }
}

async function syncDelete(id: string): Promise<void> {
  if (!window.electronAPI) return
  try {
    await deleteMemoryFile(id)
  } catch (err) {
    console.error('[memoryStore] delete failed', err)
  }
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  memories: {},
  hydrated: false,

  hydrate: async () => {
    if (!window.electronAPI) return // browser dev fallback
    try {
      const files = await loadAllMemories()
      const map: Record<string, MemoryEntry> = {}
      for (const f of files) {
        map[f.id] = {
          id: f.id,
          content: f.content,
          category: f.category as MemoryCategory,
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
        }
      }
      set({ memories: map, hydrated: true })
    } catch (err) {
      console.error('[memoryStore] hydrate failed', err)
    }
  },

  addMemory: (content, category) => {
    const id = makeMemId()
    const now = Date.now()
    const entry: MemoryEntry = { id, content, category, createdAt: now, updatedAt: now }
    set((s) => ({ memories: { ...s.memories, [id]: entry } }))
    syncSave(entry)
    return id
  },

  updateMemory: (id, content, category) => {
    const entry = get().memories[id]
    if (!entry) return
    const updated = { ...entry, content, category, updatedAt: Date.now() }
    set((s) => ({
      memories: { ...s.memories, [id]: updated },
    }))
    syncSave(updated)
  },

  deleteMemory: (id) => {
    set((s) => {
      const rest = { ...s.memories }
      delete rest[id]
      return { memories: rest }
    })
    syncDelete(id)
  },

  getAllMemories: () => sortByNewest(Object.values(get().memories)),

  searchMemories: (query) => {
    const q = query.toLowerCase()
    return sortByNewest(
      Object.values(get().memories).filter((m) => m.content.toLowerCase().includes(q)),
    )
  },
}))
