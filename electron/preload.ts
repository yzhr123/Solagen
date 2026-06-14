import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  // Window control
  moveWindowBy: (deltaX: number, deltaY: number) => {
    ipcRenderer.send('window:move-by', deltaX, deltaY)
  },
  moveWindowTo: (x: number, y: number) => {
    ipcRenderer.send('window:move-to', x, y)
  },
  getWindowPosition: (): Promise<[number, number]> => {
    return ipcRenderer.invoke('window:get-position')
  },
  togglePin: () => {
    ipcRenderer.send('window:toggle-pin')
  },
  resize: (width: number, height: number) => {
    ipcRenderer.send('window:resize', width, height)
  },
  setResizable: (resizable: boolean) => {
    ipcRenderer.send('window:set-resizable', resizable)
  },
  centerWindow: () => {
    ipcRenderer.send('window:center')
  },

  // API proxy (bypass CORS, supports tool calls)
  apiChatCompletion: (opts: ApiCompletionOpts): Promise<ApiCompletionResult> => {
    return ipcRenderer.invoke('api:chat-completions', opts)
  },

  // Lark CLI execution
  execLarkCli: (args: string[]): Promise<string> => {
    return ipcRenderer.invoke('api:exec-lark-cli', args)
  },

  // Memories: flat .md files
  loadMemories: (): Promise<FsLoadDirResult> => {
    return ipcRenderer.invoke('fs:load-memories')
  },
  saveMemory: (fileName: string, frontmatter: Record<string, string | number | boolean>, body: string): Promise<boolean> => {
    return ipcRenderer.invoke('fs:save-memory', fileName, frontmatter, body)
  },
  deleteMemory: (fileName: string): Promise<boolean> => {
    return ipcRenderer.invoke('fs:delete-memory', fileName)
  },

  // Skills: directory/SKILL.md (OpenCode agent skill format)
  loadSkills: (): Promise<FsLoadSkillDirResult> => {
    return ipcRenderer.invoke('fs:load-skills')
  },
  saveSkill: (name: string, frontmatter: Record<string, string | number | boolean>, body: string): Promise<boolean> => {
    return ipcRenderer.invoke('fs:save-skill', name, frontmatter, body)
  },
  deleteSkill: (name: string): Promise<boolean> => {
    return ipcRenderer.invoke('fs:delete-skill', name)
  },
  renameSkill: (oldName: string, newName: string): Promise<boolean> => {
    return ipcRenderer.invoke('fs:rename-skill', oldName, newName)
  },

  // App controls
  quit: () => {
    ipcRenderer.invoke('app:quit')
  },

  // Generated files: data/generated/
  saveGeneratedFile: (fileName: string, content: string): Promise<GeneratedSaveResult> => {
    return ipcRenderer.invoke('fs:save-generated', fileName, content)
  },
  listGeneratedFiles: (): Promise<GeneratedFileEntry[]> => {
    return ipcRenderer.invoke('fs:list-generated')
  },
  browseDir: (dirPath?: string): Promise<{ baseDir: string; files: GeneratedFileEntry[] }> => {
    return ipcRenderer.invoke('fs:browse-dir', dirPath || '')
  },
  readGeneratedFile: (fileName: string): Promise<GeneratedReadResult> => {
    return ipcRenderer.invoke('fs:read-generated', fileName)
  },
  deleteGeneratedFile: (fileName: string): Promise<{ success: boolean }> => {
    return ipcRenderer.invoke('fs:delete-generated', fileName)
  },
  openGeneratedFile: (fileName: string): void => {
    ipcRenderer.invoke('fs:open-generated', fileName)
  },
  openDir: (dirPath: string): void => {
    ipcRenderer.send('fs:open-dir', dirPath)
  },
  pickIconFile: (): Promise<string | null> => {
    return ipcRenderer.invoke('dialog:pick-icon')
  },
  readImageAsDataUrl: (filePath: string): Promise<string | null> => {
    return ipcRenderer.invoke('fs:read-image', filePath)
  },

  // Store persistence (file-based, survives LevelDB resets)
  readStoreState: (name: string): Promise<string | null> => {
    return ipcRenderer.invoke('store:read-state', name)
  },
  writeStoreState: (name: string, data: string | null): Promise<void> => {
    return ipcRenderer.invoke('store:write-state', name, data)
  },

  // Window hide (same as Alt+S)
  hideWindow: () => {
    ipcRenderer.send('window:hide')
  },

  // Shell execution (dangerous commands require confirmation in renderer)
  execShell: (command: string, opts?: { cwd?: string }): Promise<{ success: boolean; stdout: string; stderr?: string; error?: string }> => {
    return ipcRenderer.invoke('shell:exec', command, opts)
  },
  resolvePath: (baseDir: string, target: string): Promise<{ success: boolean; path?: string; error?: string }> => {
    return ipcRenderer.invoke('shell:resolve-path', baseDir, target)
  },
  getCwd: (): Promise<string> => {
    return ipcRenderer.invoke('shell:get-cwd')
  },

  // Open speech recognition page in browser
  openSpeechPage: () => {
    ipcRenderer.invoke('speech:open')
  },
  onSpeechInput: (callback: (text: string) => void) => {
    const handler = (_event: unknown, text: string) => callback(text)
    ipcRenderer.on('speech:input', handler)
    return () => ipcRenderer.removeListener('speech:input', handler)
  },

  // Notification
  showNotification: (title: string, body: string) => {
    ipcRenderer.send('notification:show', title, body)
  },

  // Context menu (event-based, menu stays open between selections)
  openContextMenu: (items: { id: string; label: string; type?: 'separator' }[]) => {
    ipcRenderer.send('menu:open', items)
  },
  onMenuAction: (callback: (id: string) => void) => {
    const handler = (_event: unknown, id: string) => callback(id)
    ipcRenderer.on('menu:action', handler)
    return () => ipcRenderer.removeListener('menu:action', handler)
  },
  onMenuClose: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('menu:close', handler)
    return () => ipcRenderer.removeListener('menu:close', handler)
  },
})
