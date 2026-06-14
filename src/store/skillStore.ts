import { create } from 'zustand'
import { loadAllSkills, saveSkillFile, deleteSkillFile, renameSkillFile, type SkillFile } from '../services/fileStorage'

export interface SkillEntry {
  id: string
  name: string
  description: string
  content: string
  enabled: boolean
  createdAt: number
  updatedAt: number
}

interface SkillStore {
  skills: Record<string, SkillEntry>
  hydrated: boolean

  hydrate: () => Promise<void>
  addSkill: (name: string, description: string, content: string) => string
  updateSkill: (id: string, patch: Partial<Pick<SkillEntry, 'name' | 'description' | 'content'>>) => void
  deleteSkill: (id: string) => void
  toggleEnabled: (id: string) => void
  getEnabledSkills: () => SkillEntry[]
  getAllSkills: () => SkillEntry[]
}

let skillCounter = 0
function makeSkillId(): string {
  return `skill_${++skillCounter}_${Date.now()}`
}

function sortByNewest(entries: SkillEntry[]): SkillEntry[] {
  return [...entries].sort((a, b) => b.createdAt - a.createdAt)
}

function toSkillFile(entry: SkillEntry): SkillFile {
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    content: entry.content,
    enabled: String(entry.enabled),
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  }
}

async function syncSave(entry: SkillEntry): Promise<void> {
  if (!window.electronAPI) return
  try {
    await saveSkillFile(toSkillFile(entry))
  } catch (err) {
    console.error('[skillStore] save failed', err)
  }
}

async function syncDelete(name: string): Promise<void> {
  if (!window.electronAPI) return
  try {
    await deleteSkillFile(name)
  } catch (err) {
    console.error('[skillStore] delete failed', err)
  }
}

async function syncRename(oldName: string, newName: string): Promise<void> {
  if (!window.electronAPI) return
  try {
    await renameSkillFile(oldName, newName)
  } catch (err) {
    console.error('[skillStore] rename failed', err)
  }
}

export const useSkillStore = create<SkillStore>((set, get) => ({
  skills: {},
  hydrated: false,

  hydrate: async () => {
    if (!window.electronAPI) return
    try {
      const files = await loadAllSkills()
      const map: Record<string, SkillEntry> = {}
      for (const f of files) {
        map[f.id] = {
          id: f.id,
          name: f.name,
          description: f.description,
          content: f.content,
          enabled: f.enabled === 'true',
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
        }
      }
      set({ skills: map, hydrated: true })
    } catch (err) {
      console.error('[skillStore] hydrate failed', err)
    }
  },

  addSkill: (name, description, content) => {
    const id = makeSkillId()
    const now = Date.now()
    const entry: SkillEntry = { id, name, description, content, enabled: true, createdAt: now, updatedAt: now }
    set((s) => ({
      skills: {
        ...s.skills,
        [id]: entry,
      },
    }))
    syncSave(entry)
    return id
  },

  updateSkill: (id, patch) => {
    const entry = get().skills[id]
    if (!entry) return
    const oldName = entry.name
    const updated = { ...entry, ...patch, updatedAt: Date.now() }
    set((s) => ({
      skills: { ...s.skills, [id]: updated },
    }))
    if (patch.name && patch.name !== oldName) {
      syncRename(oldName, patch.name).then(() => syncSave(updated))
    } else {
      syncSave(updated)
    }
  },

  deleteSkill: (id) => {
    const entry = get().skills[id]
    if (!entry) return
    set((s) => {
      const rest = { ...s.skills }
      delete rest[id]
      return { skills: rest }
    })
    syncDelete(entry.name)
  },

  toggleEnabled: (id) => {
    const entry = get().skills[id]
    if (!entry) return
    const updated = { ...entry, enabled: !entry.enabled }
    set((s) => ({
      skills: {
        ...s.skills,
        [id]: updated,
      },
    }))
    syncSave(updated)
  },

  getEnabledSkills: () => Object.values(get().skills).filter((s) => s.enabled),

  getAllSkills: () => sortByNewest(Object.values(get().skills)),
}))
