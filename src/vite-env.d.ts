/// <reference types="vite/client" />

interface ToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

interface ToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

interface ApiCompletionOpts {
  baseUrl: string
  apiKey: string
  model: string
  messages: { role: string; content: string | null }[]
  tools?: ToolDef[]
}

/** Full API response — text or tool_calls */
interface ApiCompletionResult {
  content: string | null
  toolCalls: ToolCall[] | null
}

/** One parsed .md file from the data directory (flat files). */
interface FsMdEntry {
  fileName: string
  fm: Record<string, string>
  body: string
}
type FsLoadDirResult = FsMdEntry[]

/** One parsed skill from a <dir>/SKILL.md (OpenCode agent format). */
interface FsSkillEntry {
  dirName: string
  fm: Record<string, string>
  body: string
}
type FsLoadSkillDirResult = FsSkillEntry[]

interface GeneratedFileEntry {
  fileName: string
  size: number
  createdAt: number
}

interface GeneratedSaveResult {
  success: boolean
  fileName: string
  size: number
  createdAt: number
}

interface GeneratedReadResult {
  success: boolean
  fileName?: string
  content?: string
  size?: number
  error?: string
}

interface ElectronAPI {
  moveWindowBy: (dx: number, dy: number) => void
  moveWindowTo: (x: number, y: number) => void
  getWindowPosition: () => Promise<[number, number]>
  togglePin: () => void
  resize: (width: number, height: number) => void
  setResizable: (resizable: boolean) => void
  centerWindow: () => void
  apiChatCompletion: (opts: ApiCompletionOpts) => Promise<ApiCompletionResult>
  execLarkCli: (args: string[]) => Promise<string>

  // Memories: flat .md files
  loadMemories: () => Promise<FsLoadDirResult>
  saveMemory: (fileName: string, frontmatter: Record<string, string | number | boolean>, body: string) => Promise<boolean>
  deleteMemory: (fileName: string) => Promise<boolean>

  // Skills: directory/SKILL.md (OpenCode agent skill format)
  loadSkills: () => Promise<FsLoadSkillDirResult>
  saveSkill: (name: string, frontmatter: Record<string, string | number | boolean>, body: string) => Promise<boolean>
  deleteSkill: (name: string) => Promise<boolean>
  renameSkill: (oldName: string, newName: string) => Promise<boolean>

  // App controls
  quit: () => Promise<void>

  // Generated files: data/generated/
  saveGeneratedFile: (fileName: string, content: string) => Promise<GeneratedSaveResult>
  listGeneratedFiles: () => Promise<GeneratedFileEntry[]>
  browseDir: (dirPath?: string) => Promise<{ baseDir: string; files: GeneratedFileEntry[] }>
  readGeneratedFile: (fileName: string) => Promise<GeneratedReadResult>
  deleteGeneratedFile: (fileName: string) => Promise<{ success: boolean }>
  openGeneratedFile: (fileName: string) => void
  openDir: (dirPath: string) => void
  pickIconFile: () => Promise<string | null>
  readImageAsDataUrl: (filePath: string) => Promise<string | null>

  // Store persistence (file-based, survives LevelDB resets)
  readStoreState: (name: string) => Promise<string | null>
  writeStoreState: (name: string, data: string | null) => Promise<void>

  // Window hide (same as Alt+S)
  hideWindow: () => void

  // Shell execution (dangerous commands require confirmation)
  execShell: (command: string) => Promise<{ success: boolean; stdout: string; stderr?: string; error?: string }>

  // Open speech recognition page in browser
  openSpeechPage: () => void
  onSpeechInput: (callback: (text: string) => void) => () => void

  // Notification
  showNotification: (title: string, body: string) => void

  // Context menu (event-based, menu stays open between selections)
  openContextMenu: (items: { id: string; label: string; type?: 'separator' }[]) => void
  onMenuAction: (callback: (id: string) => void) => () => void
  onMenuClose: (callback: () => void) => () => void
}

interface Window {
  electronAPI?: ElectronAPI
}
