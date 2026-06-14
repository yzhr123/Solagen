/**
 * File-based persistence for memories & skills.
 *
 * Memories:  data/memories/<id>.md                          (flat file)
 * Skills:    data/skills/<skill-name>/SKILL.md               (OpenCode agent skill format)
 */

/* ─── Types ─────────────────────────────────────────────────── */

export interface MemoryFile {
  id: string
  content: string
  category: string
  createdAt: number
  updatedAt: number
}

export interface SkillFile {
  id: string
  name: string
  description: string
  content: string
  enabled: string // 'true' | 'false'
  createdAt: number
  updatedAt: number
}

/* ─── Helpers ───────────────────────────────────────────────── */

function api() {
  return window.electronAPI!
}

/* ─── Memories (flat .md files) ──────────────────────────── */

function memoryFileName(id: string): string {
  return `${id}.md`
}

export async function loadAllMemories(): Promise<MemoryFile[]> {
  const raw = await api().loadMemories()
  return raw.map((entry) => ({
    id: entry.fm.id ?? entry.fileName.replace(/\.md$/, ''),
    content: entry.body,
    category: entry.fm.category || 'other',
    createdAt: Number(entry.fm.createdAt) || 0,
    updatedAt: Number(entry.fm.updatedAt) || 0,
  }))
}

export async function saveMemoryFile(entry: MemoryFile): Promise<void> {
  await api().saveMemory(
    memoryFileName(entry.id),
    { id: entry.id, category: entry.category, createdAt: entry.createdAt, updatedAt: entry.updatedAt },
    entry.content,
  )
}

export async function deleteMemoryFile(id: string): Promise<void> {
  await api().deleteMemory(memoryFileName(id))
}

/* ─── Skills (directory/SKILL.md — OpenCode agent format) ── */

export async function loadAllSkills(): Promise<SkillFile[]> {
  const raw = await api().loadSkills()
  return raw.map((entry) => ({
    id: entry.fm.id || `_fs_${entry.dirName}`,
    name: entry.fm.name || entry.dirName,
    description: entry.fm.description || '',
    content: entry.body,
    enabled: entry.fm.enabled ?? 'true',
    createdAt: Number(entry.fm.createdAt) || 0,
    updatedAt: Number(entry.fm.updatedAt) || 0,
  }))
}

export async function saveSkillFile(entry: SkillFile): Promise<void> {
  await api().saveSkill(
    entry.name,
    {
      name: entry.name,
      description: entry.description,
      id: entry.id,
      enabled: entry.enabled,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    },
    entry.content,
  )
}

export async function deleteSkillFile(name: string): Promise<void> {
  await api().deleteSkill(name)
}

export async function renameSkillFile(oldName: string, newName: string): Promise<void> {
  await api().renameSkill(oldName, newName)
}

/* ─── Generated files ─────────────────────────────────────── */

export async function saveGeneratedFile(fileName: string, content: string): Promise<GeneratedSaveResult | null> {
  if (!window.electronAPI) return null
  try {
    return await window.electronAPI.saveGeneratedFile(fileName, content)
  } catch (err) {
    console.error('[fileStorage] saveGeneratedFile failed', err)
    return null
  }
}

export async function loadGeneratedFiles(): Promise<GeneratedFileEntry[]> {
  if (!window.electronAPI) return []
  try {
    return await window.electronAPI.listGeneratedFiles()
  } catch (err) {
    console.error('[fileStorage] loadGeneratedFiles failed', err)
    return []
  }
}

export async function readGeneratedFile(fileName: string): Promise<GeneratedReadResult | null> {
  if (!window.electronAPI) return null
  try {
    return await window.electronAPI.readGeneratedFile(fileName)
  } catch (err) {
    console.error('[fileStorage] readGeneratedFile failed', err)
    return null
  }
}

export async function deleteGeneratedFile(fileName: string): Promise<boolean> {
  if (!window.electronAPI) return false
  try {
    await window.electronAPI.deleteGeneratedFile(fileName)
    return true
  } catch (err) {
    console.error('[fileStorage] deleteGeneratedFile failed', err)
    return false
  }
}
