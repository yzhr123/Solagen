import { create } from 'zustand'

// ─── Dangerous command detection ──────────────────────────

const DANGEROUS_PATTERNS = [
  /\brm\b/i, /\brmdir\b/i, /\bdel\b/i, /\bremove\b/i, /\brd\b/i, /\brmtree\b/i,
  /\bformat\b/i, /\bdiskpart\b/i, /\bfdisk\b/i,
  /\bshutdown\b/i, /\breboot\b/i, /\brestart\b/i, /\bstop-computer\b/i,
  /\bkill\b/i, /\btaskkill\b/i, /\bstop-process\b/i,
  /\bchmod\b/i, /\bchown\b/i,
  /\breg\s+(delete|add|copy)\b/i,
]

export function isDangerousCommand(command: string): boolean {
  return DANGEROUS_PATTERNS.some((re) => re.test(command))
}

// ─── Module-level resolve/reject ──

let _resolve: ((result: string) => void) | null = null
let _reject: ((err: string) => void) | null = null

// ─── Confirmation store (only for UI state) ──────────────

interface ShellStore {
  pending: string | null  // description text shown in the dialog
}

export const useShellStore = create<ShellStore>(() => ({
  pending: null,
}))

/**
 * Show a confirmation dialog with the given description.
 * Resolves when user clicks "允许执行", rejects when user clicks "取消".
 * The caller (tool handler) is responsible for performing the actual operation
 * after the promise resolves.
 */
export function requestConfirm(description: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    _resolve = resolve
    _reject = reject
    useShellStore.setState({ pending: description })
  })
}

/** User confirmed — resolve the pending promise (caller then does the actual work). */
export function confirmShell(): void {
  const resolve = _resolve
  const reject = _reject
  if (!resolve || !reject) return
  _resolve = null
  _reject = null
  useShellStore.setState({ pending: null })
  resolve('confirmed')
}

/** User cancelled. */
export function cancelShell(): void {
  const reject = _reject
  _resolve = null
  _reject = null
  useShellStore.setState({ pending: null })
  if (reject) reject('用户取消了操作')
}

// ─── Shell execution (called from api.ts tool handler) ──

export async function executeShell(command: string): Promise<Record<string, unknown>> {
  if (isDangerousCommand(command)) {
    try {
      await requestConfirm(command)
      // User confirmed — now execute
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, error: `用户取消了操作: ${msg}` }
    }
  }

  if (!window.electronAPI?.execShell) {
    return { success: false, error: 'execShell 不可用（非 Electron 环境）' }
  }

  try {
    return await window.electronAPI.execShell(command)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, error: msg }
  }
}
