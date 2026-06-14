import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type RepeatMode = 'none' | 'daily' | 'weekly' | 'hourly'

export interface ScheduleEntry {
  id: string
  title: string
  message: string
  triggerAt: number        // Next trigger timestamp (epoch ms)
  repeat: RepeatMode
  enabled: boolean
  lastTriggered: number | null
  createdAt: number
}

interface ScheduleStore {
  schedules: Record<string, ScheduleEntry>

  addSchedule: (title: string, message: string, triggerAt: number, repeat: RepeatMode) => string
  deleteSchedule: (id: string) => void
  toggleEnabled: (id: string) => void
  updateSchedule: (id: string, patch: Partial<Pick<ScheduleEntry, 'title' | 'message' | 'triggerAt' | 'repeat'>>) => void
  markTriggered: (id: string) => void
  getDueSchedules: () => ScheduleEntry[]
}

let schedCounter = 0
function makeSchedId(): string {
  return `sched_${++schedCounter}_${Date.now()}`
}

export const useScheduleStore = create<ScheduleStore>()(
  persist(
    (set, get) => ({
  schedules: {},

  addSchedule: (title, message, triggerAt, repeat) => {
    const id = makeSchedId()
    const entry: ScheduleEntry = {
      id,
      title,
      message,
      triggerAt,
      repeat,
      enabled: true,
      lastTriggered: null,
      createdAt: Date.now(),
    }
    set((s) => ({ schedules: { ...s.schedules, [id]: entry } }))
    return id
  },

  deleteSchedule: (id) => {
    set((s) => {
      const rest = { ...s.schedules }
      delete rest[id]
      return { schedules: rest }
    })
  },

  toggleEnabled: (id) => {
    set((s) => {
      const entry = s.schedules[id]
      if (!entry) return s
      return {
        schedules: {
          ...s.schedules,
          [id]: { ...entry, enabled: !entry.enabled },
        },
      }
    })
  },

  updateSchedule: (id, patch) => {
    set((s) => {
      const entry = s.schedules[id]
      if (!entry) return s
      return {
        schedules: { ...s.schedules, [id]: { ...entry, ...patch } },
      }
    })
  },

  markTriggered: (id) => {
    set((s) => {
      const entry = s.schedules[id]
      if (!entry) return s

      const now = Date.now()
      let nextTrigger: number

      switch (entry.repeat) {
        case 'hourly':
          nextTrigger = now + 60 * 60 * 1000
          break
        case 'daily':
          nextTrigger = now + 24 * 60 * 60 * 1000
          break
        case 'weekly':
          nextTrigger = now + 7 * 24 * 60 * 60 * 1000
          break
        default:
          nextTrigger = entry.triggerAt  // 'none' — keep original (will be past, won't fire again)
      }

      return {
        schedules: {
          ...s.schedules,
          [id]: {
            ...entry,
            lastTriggered: now,
            triggerAt: nextTrigger,
            enabled: entry.repeat === 'none' ? false : entry.enabled, // disable one-shot after fire
          },
        },
      }
    })
  },

  getDueSchedules: () => {
    const now = Date.now()
    return Object.values(get().schedules).filter(
      (s) => s.enabled && s.triggerAt <= now,
    )
  },
}),
  {
    name: 'solagen-schedules',
  },
))
