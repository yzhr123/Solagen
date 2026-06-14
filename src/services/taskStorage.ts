/**
 * File-based persistent storage for task items.
 * Uses existing Electron IPC (store:read-state / store:write-state) via electronAPI.
 */

export interface TaskItem {
  id: string
  title: string
  completed: boolean
  createdAt: number
  completedAt?: number
}

const STORAGE_KEY = 'tasks-data'

let cached: TaskItem[] | null = null

async function load(): Promise<TaskItem[]> {
  if (cached) return cached
  const raw = await window.electronAPI?.readStoreState(STORAGE_KEY)
  cached = (raw ? (JSON.parse(raw) as TaskItem[]) : [])
  return cached!
}

async function flush(): Promise<void> {
  await window.electronAPI?.writeStoreState(STORAGE_KEY, JSON.stringify(cached ?? []))
}

/** Generate a unique task ID. */
export function makeTaskId(): string {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export const taskStorage = {
  /** Get all tasks. */
  async getAll(): Promise<TaskItem[]> {
    return load()
  },

  /** Add a new task. */
  async add(task: TaskItem): Promise<void> {
    const tasks = await load()
    tasks.push(task)
    cached = tasks
    await flush()
  },

  /** Update an existing task. */
  async update(id: string, patch: Partial<Omit<TaskItem, 'id'>>): Promise<void> {
    const tasks = await load()
    const idx = tasks.findIndex((t) => t.id === id)
    if (idx === -1) return
    tasks[idx] = { ...tasks[idx], ...patch }
    cached = tasks
    await flush()
  },

  /** Delete a task by ID. */
  async delete(id: string): Promise<void> {
    const tasks = await load()
    const idx = tasks.findIndex((t) => t.id === id)
    if (idx === -1) return
    tasks.splice(idx, 1)
    cached = tasks
    await flush()
  },

  /** Toggle a task's completed state. */
  async toggle(id: string): Promise<TaskItem | null> {
    const tasks = await load()
    const idx = tasks.findIndex((t) => t.id === id)
    if (idx === -1) return null
    const t = tasks[idx]
    t.completed = !t.completed
    t.completedAt = t.completed ? Date.now() : undefined
    cached = tasks
    await flush()
    return t
  },

  /** Clear cache so next read reloads from disk. */
  invalidateCache(): void {
    cached = null
  },
}
