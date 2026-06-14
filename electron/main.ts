import { app, BrowserWindow, ipcMain, screen, net, shell, globalShortcut, session, dialog, Notification } from 'electron'
import path from 'path'
import fs from 'fs'
import http from 'http'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

// ─── Load .env file if present (gitignored, for local overrides) ───
try {
  const envPath = path.join(__dirname, '..', '.env')
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const sep = trimmed.indexOf('=')
      if (sep === -1) continue
      const key = trimmed.slice(0, sep).trim()
      const val = trimmed.slice(sep + 1).trim()
      // Only set if not already present (process.env takes precedence)
      if (key && process.env[key] === undefined) {
        process.env[key] = val
      }
    }
  }
} catch { /* .env is optional */ }

interface ToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

const DATA_HOME = process.env.SOLAGEN_DATA_HOME || app.getPath('userData')
app.setPath('userData', DATA_HOME)
app.commandLine.appendSwitch('disable-gpu-cache')
app.commandLine.appendSwitch('disable-gpu-compositing')
app.commandLine.appendSwitch('enable-features', 'WebSpeech')

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 120,
    height: 120,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Allow microphone access for Web Speech API
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      if (permission === 'media' || permission === 'mediaKeySystem' || permission === 'speech') {
        callback(true)
      } else {
        callback(false)
      }
    },
  )

  const primaryDisplay = screen.getPrimaryDisplay()
  const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize
  const winBounds = mainWindow.getBounds()
  mainWindow.setPosition(
    Math.round(screenWidth - winBounds.width - 40),
    Math.round(screenHeight / 2 - winBounds.height / 2),
  )
}

// Ensure data directories exist on startup
function initDataDirs() {
  ensureDir(MEMORIES_DIR)
  ensureDir(SKILLS_DIR)
  ensureDir(GENERATED_DIR)
}

app.whenReady().then(() => {
  initDataDirs()
  createWindow()

  // Global shortcut: Alt+S to summon/hide window
  globalShortcut.register('Alt+S', () => {
    if (!mainWindow) return
    if (mainWindow.isVisible()) {
      mainWindow.hide()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

// ─── Data directory (memories + skills .md files) ───────────────

function getDataDir(): string {
  if (process.env.VITE_DEV_SERVER_URL) {
    // Dev: __dirname = dist-electron/  →  project root / data
    return path.resolve(__dirname, '..', 'data')
  }
  // Production: store in userData
  return path.join(app.getPath('userData'), 'data')
}

const MEMORIES_DIR = path.join(getDataDir(), 'memories')
const SKILLS_DIR = path.join(getDataDir(), 'skills')
const GENERATED_DIR = path.join(getDataDir(), 'generated')

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

function parseFrontmatter(raw: string): { fm: Record<string, string>; body: string } | null {
  // Normalize CRLF → LF so regex works on Windows-edited files
  const normalized = raw.replace(/\r\n/g, '\n')
  const m = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) return null
  const fm: Record<string, string> = {}
  for (const line of m[1].split('\n')) {
    const sep = line.indexOf(': ')
    if (sep > 0) {
      fm[line.slice(0, sep).trim()] = line.slice(sep + 2).trim()
    }
  }
  return { fm, body: m[2].trim() }
}

function formatFrontmatter(fm: Record<string, string | number | boolean>, body: string): string {
  const lines = Object.entries(fm).map(([k, v]) => `${k}: ${v}`)
  return `---\n${lines.join('\n')}\n---\n${body}\n`
}

// ─── Memories: flat .md files ────────────────────────────────

/** Load all memory .md files from data/memories/. */
ipcMain.handle('fs:load-memories', async () => {
  ensureDir(MEMORIES_DIR)
  const files = fs.readdirSync(MEMORIES_DIR).filter((f) => f.endsWith('.md'))
  const result: Array<{ fileName: string; fm: Record<string, string>; body: string }> = []
  for (const file of files) {
    const raw = fs.readFileSync(path.join(MEMORIES_DIR, file), 'utf-8')
    const parsed = parseFrontmatter(raw)
    if (parsed) result.push({ fileName: file, fm: parsed.fm, body: parsed.body })
  }
  return result
})

/** Save one memory .md file. */
ipcMain.handle('fs:save-memory', async (
  _event, fileName: string, frontmatter: Record<string, string | number | boolean>, body: string,
) => {
  ensureDir(MEMORIES_DIR)
  fs.writeFileSync(path.join(MEMORIES_DIR, fileName), formatFrontmatter(frontmatter, body), 'utf-8')
  return true
})

/** Delete one memory .md file. */
ipcMain.handle('fs:delete-memory', async (_event, fileName: string) => {
  const fp = path.join(MEMORIES_DIR, fileName)
  if (fs.existsSync(fp)) fs.unlinkSync(fp)
  return true
})

// ─── Skills: directory/SKILL.md (OpenCode agent skill format) ─

/** Load all skills — each skill is a subdirectory containing SKILL.md. */
ipcMain.handle('fs:load-skills', async () => {
  ensureDir(SKILLS_DIR)
  const entries = fs.readdirSync(SKILLS_DIR, { withFileTypes: true })
  const result: Array<{ dirName: string; fm: Record<string, string>; body: string }> = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const skillFile = path.join(SKILLS_DIR, entry.name, 'SKILL.md')
    if (!fs.existsSync(skillFile)) continue
    const raw = fs.readFileSync(skillFile, 'utf-8')
    const parsed = parseFrontmatter(raw)
    if (parsed) result.push({ dirName: entry.name, fm: parsed.fm, body: parsed.body })
  }
  return result
})

/** Save a skill as <name>/SKILL.md. Creates/replaces the directory. */
ipcMain.handle('fs:save-skill', async (
  _event, name: string, frontmatter: Record<string, string | number | boolean>, body: string,
) => {
  const dir = path.join(SKILLS_DIR, name)
  ensureDir(dir)
  fs.writeFileSync(path.join(dir, 'SKILL.md'), formatFrontmatter(frontmatter, body), 'utf-8')
  return true
})

/** Delete a skill directory recursively. */
ipcMain.handle('fs:delete-skill', async (_event, name: string) => {
  const dir = path.join(SKILLS_DIR, name)
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return true
})

/** Rename a skill directory (from → to). */
ipcMain.handle('fs:rename-skill', async (_event, oldName: string, newName: string) => {
  const oldDir = path.join(SKILLS_DIR, oldName)
  const newDir = path.join(SKILLS_DIR, newName)
  if (!fs.existsSync(oldDir)) return false
  if (oldDir === newDir) return true
  ensureDir(path.dirname(newDir))
  fs.renameSync(oldDir, newDir)
  return true
})

// ─── Generated files: data/generated/ ───────────────────────────

ipcMain.handle('fs:save-generated', async (_event, fileName: string, content: string) => {
  ensureDir(GENERATED_DIR)
  // Ensure subdirectory exists if fileName contains path
  const dirName = path.dirname(fileName)
  if (dirName !== '.') {
    const subDir = path.join(GENERATED_DIR, dirName)
    if (!fs.existsSync(subDir)) fs.mkdirSync(subDir, { recursive: true })
  }
  const fp = path.join(GENERATED_DIR, fileName)
  fs.writeFileSync(fp, content, 'utf-8')
  const stat = fs.statSync(fp)
  return { success: true, fileName, size: stat.size, createdAt: stat.birthtimeMs }
})

ipcMain.handle('fs:list-generated', async () => {
  ensureDir(GENERATED_DIR)
  const result: Array<{ fileName: string; size: number; createdAt: number }> = []

  function walkDir(dir: string, prefix: string) {
    let entries: string[]
    try { entries = fs.readdirSync(dir) } catch { return }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry)
      try {
        const stat = fs.statSync(fullPath)
        if (stat.isFile()) {
          result.push({ fileName: prefix ? `${prefix}/${entry}` : entry, size: stat.size, createdAt: stat.birthtimeMs })
        } else if (stat.isDirectory()) {
          walkDir(fullPath, prefix ? `${prefix}/${entry}` : entry)
        }
      } catch { /* skip */ }
    }
  }

  walkDir(GENERATED_DIR, '')
  result.sort((a, b) => b.createdAt - a.createdAt)
  return result
})

ipcMain.handle('fs:read-generated', async (_event, fileName: string) => {
  const fp = path.join(GENERATED_DIR, fileName)
  if (!fs.existsSync(fp)) return { success: false, error: `文件不存在: ${fileName}` }
  const content = fs.readFileSync(fp, 'utf-8')
  const stat = fs.statSync(fp)
  return { success: true, fileName, content, size: stat.size }
})

ipcMain.handle('fs:delete-generated', async (_event, fileName: string) => {
  const fp = path.join(GENERATED_DIR, fileName)
  if (fs.existsSync(fp)) fs.unlinkSync(fp)
  return { success: true }
})

ipcMain.handle('fs:open-generated', async (_event, fileName: string) => {
  const fp = path.join(GENERATED_DIR, fileName)
  if (!fs.existsSync(fp)) return { success: false, error: `文件不存在: ${fileName}` }
  shell.openPath(fp)
  return { success: true }
})

ipcMain.on('fs:open-dir', (_event, dirPath: string) => {
  if (dirPath && fs.existsSync(dirPath)) {
    shell.openPath(dirPath)
  }
})

ipcMain.handle('fs:read-image', async (_event, filePath: string) => {
  try {
    if (!fs.existsSync(filePath)) return null
    const ext = path.extname(filePath).toLowerCase().replace('.', '')
    const mime: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', ico: 'image/x-icon', svg: 'image/svg+xml', webp: 'image/webp' }
    const data = fs.readFileSync(filePath)
    const base64 = data.toString('base64')
    return `data:${mime[ext] || 'image/png'};base64,${base64}`
  } catch { return null }
})

// ─── Store persistence (file-based, not localStorage) ───────

const STORE_DIR = path.join(getDataDir(), 'store')

ipcMain.handle('store:read-state', async (_event, name: string) => {
  const fp = path.join(STORE_DIR, `${name}.json`)
  if (!fs.existsSync(fp)) return null
  return fs.readFileSync(fp, 'utf-8')
})

ipcMain.handle('store:write-state', async (_event, name: string, data: string | null) => {
  ensureDir(STORE_DIR)
  const fp = path.join(STORE_DIR, `${name}.json`)
  if (data === null) {
    if (fs.existsSync(fp)) fs.unlinkSync(fp)
    return
  }
  fs.writeFileSync(fp, data, 'utf-8')
})

ipcMain.handle('dialog:pick-icon', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'ico', 'svg', 'webp'] }],
  })
  return result.canceled ? null : result.filePaths[0]
})

// ─── IPC: Browse any directory ─────────────────────────────────

ipcMain.handle('fs:browse-dir', async (_event, dirPath: string) => {
  const target = dirPath && fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory() ? dirPath : ''
  let baseDir: string
  if (!target) {
    // Fallback to generated dir
    baseDir = GENERATED_DIR
    ensureDir(GENERATED_DIR)
  } else {
    baseDir = target
  }
  const result: Array<{ fileName: string; size: number; createdAt: number }> = []
  const dirsWithContent = new Set<string>() // tracks dirs that have at least one file
  function walk(dir: string, prefix: string) {
    let entries: string[]
    try { entries = fs.readdirSync(dir) } catch { return }
    for (const entry of entries) {
      const fp = path.join(dir, entry)
      try {
        const stat = fs.statSync(fp)
        if (stat.isFile()) {
          const name = prefix ? `${prefix}/${entry}` : entry
          result.push({ fileName: name, size: stat.size, createdAt: stat.birthtimeMs })
          // Mark all parent dirs as having content
          let p = prefix
          while (p) { dirsWithContent.add(p); const i = p.lastIndexOf('/'); p = i > 0 ? p.slice(0, i) : '' }
        } else if (stat.isDirectory()) {
          walk(fp, prefix ? `${prefix}/${entry}` : entry)
        }
      } catch { /* skip */ }
    }
    // If this dir is empty (no files anywhere inside) and not root, add it
    if (!dirsWithContent.has(prefix) && prefix) {
      result.push({ fileName: prefix, size: -1, createdAt: Date.now() })
    }
  }
  walk(baseDir, '')
  result.sort((a, b) => b.createdAt - a.createdAt)
  return { baseDir: target || baseDir, files: result }
})

// ─── IPC: Lark CLI execution ────────────────────────────────────

ipcMain.handle('api:exec-lark-cli', async (_event, args: string[]) => {
  try {
    const cmd = `lark-cli ${args.join(' ')}`
    const { stdout, stderr } = await execFileAsync('cmd.exe', ['/c', cmd], {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, NODE_NO_WARNINGS: '1' },
    })
    const result: Record<string, unknown> = { success: true, stdout: stdout.slice(0, 10000) }
    if (stderr) result.stderr = stderr.slice(0, 2000)
    return JSON.stringify(result)
  } catch (err: unknown) {
    const e = err as { stderr?: string | Buffer; stdout?: string | Buffer; message?: string; code?: number }
    const detail = (e.stderr || e.stdout || '').toString().slice(0, 500)
    return JSON.stringify({
      success: false,
      error: e.message || 'lark-cli 执行失败',
      details: detail,
    })
  }
})

// ─── IPC: App quit ────────────────────────────────────────────────

ipcMain.handle('app:quit', () => {
  app.quit()
})

// ─── IPC: Window ────────────────────────────────────────────────

ipcMain.on('window:move-by', (_event, deltaX: number, deltaY: number) => {
  if (!mainWindow) return
  const [x, y] = mainWindow.getPosition()
  mainWindow.setPosition(Math.round(x + deltaX), Math.round(y + deltaY))
})

ipcMain.on('window:move-to', (_event, x: number, y: number) => {
  if (!mainWindow) return
  mainWindow.setPosition(Math.round(x), Math.round(y))
})

ipcMain.handle('window:get-position', () => {
  if (!mainWindow) return [0, 0]
  return mainWindow.getPosition()
})

ipcMain.on('window:toggle-pin', () => {
  if (!mainWindow) return
  mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop())
})

ipcMain.on('window:resize', (_event, width: number, height: number) => {
  if (!mainWindow) return
  const [oldW, oldH] = mainWindow.getSize()
  const [oldX, oldY] = mainWindow.getPosition()
  const newX = Math.round(oldX + (oldW - width) / 2)
  const newY = Math.round(oldY + (oldH - height) / 2)
  mainWindow.setBounds({
    x: newX,
    y: newY,
    width: Math.round(width),
    height: Math.round(height),
  })
})

ipcMain.on('window:set-resizable', (_event, resizable: boolean) => {
  if (!mainWindow) return
  mainWindow.setResizable(resizable)
})

ipcMain.on('window:center', () => {
  if (!mainWindow) return
  mainWindow.center()
})

ipcMain.on('window:hide', () => {
  if (!mainWindow) return
  mainWindow.hide()
})

// ─── IPC: Native notification ────────────────────────────────

ipcMain.on('notification:show', (_event, title: string, body: string) => {
  if (!mainWindow) return
  const notif = new Notification({ title, body })
  notif.show()
})

// ─── IPC: Shell execution ──────────────────────────────────

ipcMain.handle('shell:exec', async (_event, command: string, opts?: { cwd?: string }) => {
  if (!mainWindow) return { success: false, error: '窗口未初始化' }

  // Use PowerShell for Windows shell execution
  const isWin = process.platform === 'win32'
  const cmd = isWin
    ? ['powershell', '-NoProfile', '-Command', command]
    : ['sh', '-c', command]

  try {
    const execOpts: Record<string, unknown> = {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    }
    if (opts?.cwd) execOpts.cwd = opts.cwd
    const { stdout, stderr } = await execFileAsync(cmd[0], cmd.slice(1), execOpts as any)
    return {
      success: true,
      stdout: stdout.length > 10000 ? stdout.slice(0, 10000) + '\n... [输出已截断]' : stdout,
      stderr: stderr || undefined,
    }
  } catch (err: any) {
    return {
      success: false,
      error: err.message || String(err),
      stdout: err.stdout?.toString() || '',
      stderr: err.stderr?.toString() || '',
    }
  }
})

// ─── IPC: Resolve path (for terminal cd) ────────────────────
ipcMain.handle('shell:resolve-path', async (_event, baseDir: string, target: string) => {
  try {
    // ~ → user home
    let resolvedTarget = target
    if (target.startsWith('~')) {
      resolvedTarget = target.replace(/^~/, process.env.USERPROFILE || process.env.HOME || '')
    }
    const resolved = path.resolve(baseDir || process.cwd(), resolvedTarget)
    const stat = await fs.promises.stat(resolved)
    if (!stat.isDirectory()) {
      return { success: false, error: '目标不是一个目录' }
    }
    return { success: true, path: resolved }
  } catch (err: any) {
    return { success: false, error: `目录不存在: ${err.message}` }
  }
})

// ─── IPC: Get initial cwd ───────────────────────────────────
ipcMain.handle('shell:get-cwd', async () => {
  return process.cwd()
})

// ─── IPC + HTTP: Speech recognition page with auto-return ──

const SPEECH_PORT = 18789
let speechServer: http.Server | null = null

function getSpeechHtml(): string | null {
  // Dev: Vite serves it; Production: read from dist
  if (process.env.VITE_DEV_SERVER_URL) return null
  const fp = path.join(__dirname, '..', 'dist', 'speech.html')
  if (!fs.existsSync(fp)) return null
  return fs.readFileSync(fp, 'utf-8')
}

ipcMain.handle('speech:open', async () => {
  const html = getSpeechHtml()
  const devUrl = 'http://localhost:5173/speech.html'

  // Start (or reuse) the return-channel server
  if (!speechServer) {
    speechServer = http.createServer((req, res) => {
      // CORS for dev (Vite origin)
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

      if (req.method === 'OPTIONS') {
        res.writeHead(204)
        res.end()
        return
      }

      if (req.method === 'POST' && req.url === '/submit') {
        let body = ''
        req.on('data', (chunk) => (body += chunk))
        req.on('end', () => {
          try {
            const { text } = JSON.parse(body)
            if (text && mainWindow) {
              mainWindow.webContents.send('speech:input', text)
            }
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ ok: true }))
          } catch {
            res.writeHead(400)
            res.end('{"error":"bad request"}')
          }
        })
        return
      }

      // Serve speech page (production fallback, dev uses Vite)
      if (html) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(html)
      } else {
        res.writeHead(302, { Location: devUrl })
        res.end()
      }
    })
    await new Promise<void>((resolve) => speechServer.listen(SPEECH_PORT, '127.0.0.1', resolve))
  }

  shell.openExternal(devUrl)
})

// ─── IPC: Glass context menu (event-based, stays open) ──

let menuWindow: BrowserWindow | null = null

ipcMain.on('menu:open', (_event, items: { id: string; label: string; type?: 'separator' }[]) => {
  // Close existing menu
  if (menuWindow) { menuWindow.close(); menuWindow = null }

  const cursor = screen.getCursorScreenPoint()
  const menuWidth = 200
  const itemHeight = 36
  const sepHeight = 8
  const totalHeight = items.reduce((h, item) => h + (item.type === 'separator' ? sepHeight : itemHeight), 8)

  menuWindow = new BrowserWindow({
    width: menuWidth,
    height: Math.min(totalHeight, 400),
    x: cursor.x, y: cursor.y,
    frame: false, transparent: true, resizable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  })

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:transparent;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;padding:4px}
.menu{background:rgba(18,22,40,0.85);backdrop-filter:blur(28px) saturate(1.3);-webkit-backdrop-filter:blur(28px) saturate(1.3);border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:4px;box-shadow:0 8px 40px rgba(0,0,0,0.40);display:flex;flex-direction:column}
.item-row{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:8px;font-size:13px;cursor:pointer;color:rgba(255,255,255,0.60);user-select:none;transition:background 0.1s,color 0.1s}
.item-row:hover{background:rgba(255,255,255,0.06);color:rgba(255,255,255,0.85)}
.item-row.danger:hover{background:rgba(239,68,68,0.10);color:#ef4444}
.sep{height:1px;background:rgba(255,255,255,0.04);margin:4px 8px}
</style>
</head>
<body><div class="menu">${items.map((item) => {
  if (item.type === 'separator') return '<div class="sep"></div>'
  const isDanger = item.id === 'quit'
  return `<div class="item-row${isDanger?' danger':''}" data-id="${item.id}"><span>${item.label}</span></div>`
}).join('')}</div></body></html>`

  const tmpFile = path.join(app.getPath('temp'), 'solagen-menu.html')
  fs.writeFileSync(tmpFile, html, 'utf-8')
  menuWindow.loadFile(tmpFile)

  menuWindow.once('ready-to-show', () => {
    menuWindow?.show()
    menuWindow?.focus()
    menuWindow?.webContents.executeJavaScript(`
      const {ipcRenderer} = require('electron')
      document.querySelectorAll('.item-row').forEach(el => {
        el.addEventListener('click', () => {
          const id = el.dataset.id
          // Send action to main window
          ipcRenderer.send('menu:action', id)
          if (!id.startsWith('style_')) {
            window.close()
          } else {
            // Update checkmark in-place
            document.querySelectorAll('.item-row').forEach(row => {
              const txt = row.querySelector('span')
              if (!txt) return
              const raw = txt.dataset.raw || txt.textContent.replace(/^✓ /, '')
              txt.dataset.raw = raw
              txt.textContent = (row.dataset.id === id ? '✓ ' : '  ') + raw
            })
          }
        })
      })
      document.addEventListener('keydown', (e) => { if(e.key === 'Escape') window.close() })
    `)
  })

  menuWindow.on('blur', () => {
    setTimeout(() => {
      if (menuWindow && !menuWindow.isFocused()) { menuWindow.close() }
    }, 100)
  })

  menuWindow.on('closed', () => {
    menuWindow = null
    // Notify renderer that menu closed
    if (_event.sender) _event.sender.send('menu:close')
  })
})

// Forward menu actions to renderer
ipcMain.on('menu:action', (_event, id: string) => {
  if (menuWindow) {
    // Send action to the main window (the first BrowserWindow)
    BrowserWindow.getAllWindows().forEach(win => {
      if (win !== menuWindow) win.webContents.send('menu:action', id)
    })
  }
})

// ─── IPC: API Proxy (bypass CORS, supports tool calls) ─────────

ipcMain.handle('api:chat-completions', async (_event, opts: {
  baseUrl: string
  apiKey: string
  model: string
  messages: { role: string; content: string }[]
  tools?: ToolDef[]
}) => {
  const url = `${opts.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const body: Record<string, unknown> = {
    model: opts.model || 'gpt-4o',
    messages: opts.messages,
    stream: false,
  }
  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools
    body.tool_choice = 'auto'
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error')
    throw new Error(`HTTP ${response.status}: ${text}`)
  }

  const data = await response.json()
  const msg = data.choices?.[0]?.message
  if (!msg) throw new Error('API 返回格式异常')

  // Debug: log what the API returned
  console.log('[API] tool_calls:', JSON.stringify(msg.tool_calls?.length || 0))
  if (msg.content && msg.content.includes('DSML')) {
    console.log('[API] DSML content detected, length:', msg.content.length)
  }

  // Standard tool calls
  let toolCalls = msg.tool_calls?.map((tc: { id: string; type: string; function: { name: string; arguments: string } }) => ({
    id: tc.id,
    type: tc.type,
    function: { name: tc.function.name, arguments: tc.function.arguments },
  })) ?? null

  // Fallback: parse DSML-format tool calls from text (some models)
  if (!toolCalls && msg.content) {
    console.log('[API] DSML check: content starts with:', msg.content.slice(0, 50))
    const parsed = parseDsmlToolCalls(msg.content)
    if (parsed) {
      console.log('[API] DSML parsed', parsed.length, 'tool calls, name:', parsed[0].function.name)
      toolCalls = parsed
      msg.content = stripDsmlMarkup(msg.content)
      console.log('[API] after strip, content length:', msg.content?.length || 0)
      if (!msg.content) msg.content = null
    } else {
      console.log('[API] DSML parse FAILED - no invoke found')
    }
  }

  // Fallback 2: plain text tool call like `execute_lark_cli("args")` in markdown
  if (!toolCalls && msg.content) {
    const parsed = parseTextToolCalls(msg.content)
    if (parsed) {
      console.log('[API] text tool calls parsed', parsed.length)
      toolCalls = parsed
      msg.content = null
    }
  }

  return {
    content: msg.content ?? null,
    toolCalls,
  }
})

/** Parse tool calls from AI text that uses DSML or similar markup. */
function parseDsmlToolCalls(text: string): { id: string; type: string; function: { name: string; arguments: string } }[] | null {
  // Normalize full-width characters used by some models
  const normalized = text
    .replace(/[\uff1c]/g, '<')   // full-width ＜ → <
    .replace(/[\uff5c\u2502]/g, '|')  // full-width ｜ or │ → |
    .replace(/[\uff1e]/g, '>')   // full-width ＞ → >
    .replace(/[\uff0f]/g, '/')   // full-width ／ → /

  const calls: { id: string; type: string; function: { name: string; arguments: string } }[] = []
  let idx = 0
  while (idx < normalized.length) {
    const start = normalized.indexOf('invoke name="', idx)
    if (start === -1) break
    const ns = start + 13
    const ne = normalized.indexOf('"', ns)
    if (ne === -1) break
    const name = normalized.slice(ns, ne)
    const ce = normalized.indexOf('</|', ne)
    if (ce === -1) break
    const block = normalized.slice(ne, ce)
    const args: Record<string, string> = {}
    let pi = 0
    while (pi < block.length) {
      const ps = block.indexOf('parameter name="', pi)
      if (ps === -1) break
      const pns = ps + 16
      const pne = block.indexOf('"', pns)
      if (pne === -1) break
      const pn = block.slice(pns, pne)
      const vs = block.indexOf('>', pne) + 1
      if (vs === 0 || vs >= block.length) break
      const ve = block.indexOf('</|', vs)
      if (ve === -1) break
      args[pn] = block.slice(vs, ve).trim()
      pi = ve + 1
    }
    calls.push({
      id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    })
    idx = ce + 1
  }
  return calls.length > 0 ? calls : null
}

/** Strip DSML markup from text using simple string search. */
function stripDsmlMarkup(text: string): string {
  let result = text
    .replace(/[\uff1c]/g, '<')
    .replace(/[\uff5c\u2502]/g, '|')
    .replace(/[\uff1e]/g, '>')
    .replace(/[\uff0f]/g, '/')
  while (true) {
    const s = result.indexOf('<|')
    if (s === -1) break
    const e = result.indexOf('>', s)
    if (e === -1) break
    const tag = result.slice(s, e + 1)
    if (/tool_calls|invoke|parameter/i.test(tag)) {
      const closeTag = '</' + tag.slice(1)
      const ce = result.indexOf(closeTag)
      if (ce !== -1) {
        result = result.slice(0, s) + result.slice(ce + closeTag.length)
        continue
      }
    }
    break
  }
  return result.trim()
}

/** Parse plain-text tool calls like `execute_lark_cli("args")` in AI text output. */
function parseTextToolCalls(text: string): { id: string; type: string; function: { name: string; arguments: string } }[] | null {
  // Match patterns like: tool_name("arg1 arg2") or tool_name(arg1, arg2)
  const re = /(?:`\s*)?(execute_shell|execute_lark_cli|create_schedule|list_schedules|update_schedule|delete_schedule|save_memory|forget_memory|list_skills|read_skill|write_skill|delete_skill|save_file|list_generated_files|read_generated_file|delete_generated_file)\s*\(\s*"([^"]*)"\s*\)/gi
  const calls: { id: string; type: string; function: { name: string; arguments: string } }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const name = m[1]
    const rawArgs = m[2]
    calls.push({
      id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'function',
      function: { name, arguments: JSON.stringify({ args: rawArgs }) },
    })
  }
  return calls.length > 0 ? calls : null
}
