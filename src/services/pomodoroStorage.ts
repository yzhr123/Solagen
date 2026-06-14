/**
 * File-based persistent storage for pomodoro history records.
 * Uses existing Electron IPC (store:read-state / store:write-state) via electronAPI.
 * All records are stored in a single JSON file under data/store/pomodoro-history.
 */

export interface PomodoroRecord {
  /** Unique ID (ISO timestamp + random) */
  id: string
  /** Date string YYYY-MM-DD */
  date: string
  /** User-assigned tag label */
  tag: string
  /** Duration in seconds */
  duration: number
  /** Phase that completed */
  phase: 'work' | 'break'
  /** Unix timestamp (ms) when session completed */
  completedAt: number
  /** Linked task (optional) — for pomodoro + task integration */
  taskId?: string
  taskTitle?: string
}

const STORAGE_KEY = 'pomodoro-history'

let cached: PomodoroRecord[] | null = null

async function load(): Promise<PomodoroRecord[]> {
  if (cached) return cached
  const raw = await window.electronAPI?.readStoreState(STORAGE_KEY)
  cached = (raw ? (JSON.parse(raw) as PomodoroRecord[]) : [])
  return cached!
}

async function flush(): Promise<void> {
  await window.electronAPI?.writeStoreState(STORAGE_KEY, JSON.stringify(cached ?? []))
}

export const pomodoroStorage = {
  /** Add one record and persist. */
  async add(record: PomodoroRecord): Promise<void> {
    const records = await load()
    records.push(record)
    cached = records
    await flush()
  },

  /** Get all records for a specific date. */
  async getByDate(date: string): Promise<PomodoroRecord[]> {
    const records = await load()
    return records.filter((r) => r.date === date)
  },

  /** Delete a single record by ID. */
  async deleteRecord(id: string): Promise<void> {
    const records = await load()
    const idx = records.findIndex((r) => r.id === id)
    if (idx === -1) return
    records.splice(idx, 1)
    cached = records
    await flush()
  },

  /** Get all records in a date range [start, end] (inclusive). */
  async getByDateRange(start: string, end: string): Promise<PomodoroRecord[]> {
    const records = await load()
    return records.filter((r) => r.date >= start && r.date <= end)
  },

  /** Get all records ever stored. */
  async getAll(): Promise<PomodoroRecord[]> {
    return load()
  },

  /** Clear cache so next read reloads from disk. */
  invalidateCache(): void {
    cached = null
  },
}

/** Generate a unique record ID. */
export function makeRecordId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** Format today as YYYY-MM-DD. */
export function todayDateStr(): string {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** Format seconds to "Xh Ym" or "Xm Ys" display. */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}
