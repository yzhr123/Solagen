import { useState, useRef, useCallback, useEffect } from 'react'
import './RightPanel.css'

interface TerminalLine {
  id: string
  type: 'input' | 'output' | 'error'
  text: string
}

interface TerminalState {
  id: string
  name: string
  lines: TerminalLine[]
  input: string
  history: string[]
  historyIdx: number
  running: boolean
  cwd: string
}

let nextTermId = 0
const createTerm = (cwd: string): TerminalState => {
  nextTermId++
  return {
    id: `term-${nextTermId}`,
    name: `终端`,
    lines: [],
    input: '',
    history: [],
    historyIdx: -1,
    running: false,
    cwd,
  }
}

const nid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

export function RightPanel() {
  const [terminals, setTerminals] = useState<TerminalState[]>([])
  const [activeIdx, setActiveIdx] = useState(0)
  const outputRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const initRef = useRef(false)
  const tabsRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<(HTMLDivElement | null)[]>([])
  const terminalsRef = useRef<TerminalState[]>([])
  const [indicator, setIndicator] = useState({ left: 0, width: 0 })

  // Keep ref in sync for use outside state updaters
  useEffect(() => { terminalsRef.current = terminals }, [terminals])

  // Initialize first terminal with cwd from main process
  useEffect(() => {
    if (initRef.current) return
    initRef.current = true
    window.electronAPI.getCwd().then((cwd) => {
      setTerminals([createTerm(cwd)])
    })
  }, [])

  // Resize state
  const [width, setWidth] = useState(480)
  const MIN_W = 200
  const MAX_W = 800

  // Shortcut to active terminal (empty array guard for async init)
  const active = terminals.length > 0 ? (terminals[activeIdx] ?? terminals[0]) : null

  // ── Patch active terminal ──
  const patchActive = useCallback(
    (patch: Partial<TerminalState>) => {
      setTerminals((prev) => {
        const next = [...prev]
        const idx = activeIdx < next.length ? activeIdx : 0
        next[idx] = { ...next[idx], ...patch }
        return next
      })
    },
    [activeIdx],
  )

  // ── Resize handle ──
  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      const startX = e.clientX
      const startW = width
      const onMove = (ev: MouseEvent) => {
        const delta = startX - ev.clientX // 拖左→面板变宽，拖右→面板变窄
        setWidth(Math.max(MIN_W, Math.min(MAX_W, startW + delta)))
      }
      const onUp = () => {
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [width],
  )

  // ── Auto-scroll ──
  useEffect(() => {
    const el = outputRef.current
    if (!el || !active) return
    requestAnimationFrame(() => { el.scrollTop = el.scrollHeight })
  }, [active?.lines])

  // ── Focus input when terminal becomes active ──
  useEffect(() => {
    if (active) inputRef.current?.focus()
  }, [active])

  // ── Sliding tab indicator ──
  useEffect(() => {
    const tabs = tabsRef.current
    const tab = tabRefs.current[activeIdx]
    if (!tabs || !tab) return
    const cr = tabs.getBoundingClientRect()
    const tr = tab.getBoundingClientRect()
    setIndicator({ left: tr.left - cr.left + tabs.scrollLeft, width: tr.width })
  }, [activeIdx, terminals.length])

  // ── Execute command ──
  const execute = useCallback(
    async (cmd: string) => {
      const trimmed = cmd.trim()
      if (!trimmed) return

      // Read from ref to avoid stale closure and StrictMode double-invoke
      const prev = terminalsRef.current
      const idx = activeIdx < prev.length ? activeIdx : 0
      const term = prev[idx]
      if (!term || term.running) return

      const inputLine: TerminalLine = { id: nid(), type: 'input', text: `${term.cwd}> ${trimmed}` }

      // Optimistic state update (pure, no side effects)
      setTerminals((prev) => {
        const next = [...prev]
        next[idx] = {
          ...term,
          lines: [...term.lines, inputLine],
          history: [trimmed, ...term.history.filter((h) => h !== trimmed)].slice(0, 50),
          historyIdx: -1,
          input: '',
          running: true,
        }
        return next
      })

      executeCmd(trimmed, term.cwd, idx)
    },
    [activeIdx],
  )

  // ── Execute after state is optimistically updated ──
  const executeCmd = useCallback(
    async (trimmed: string, cwd: string, termIdx: number) => {

      // Handle cd locally
      const cdMatch = trimmed.match(/^cd(?:\s+(.+)|$)/)
      if (cdMatch) {
        const target = cdMatch[1] ? cdMatch[1].replace(/^"(.*)"$|^'(.*)'$/, '$1$2').trim() : '~'
        try {
          const result = await window.electronAPI.resolvePath(cwd || '', target)
          if (result.success && result.path) {
            setTerminals((prev) => {
              const next = [...prev]
              const idx = termIdx < next.length ? termIdx : 0
              next[idx] = { ...next[idx], running: false, cwd: result.path! }
              return next
            })
          } else {
            setTerminals((prev) => {
              const next = [...prev]
              const idx = termIdx < next.length ? termIdx : 0
              next[idx] = { ...next[idx], lines: [...next[idx].lines, { id: nid(), type: 'error', text: result.error || '目录不存在' }], running: false }
              return next
            })
          }
        } catch (err: any) {
          setTerminals((prev) => {
            const next = [...prev]
            const idx = termIdx < next.length ? termIdx : 0
            next[idx] = { ...next[idx], lines: [...next[idx].lines, { id: nid(), type: 'error', text: err?.message || String(err) }], running: false }
            return next
          })
        }
        inputRef.current?.focus()
        return
      }

      // Regular command — pass cwd
      try {
        const result = await window.electronAPI.execShell(trimmed, { cwd })
        if (result.success) {
          if (result.stdout) {
            setTerminals((prev) => {
              const next = [...prev]
              const idx = termIdx < next.length ? termIdx : 0
              next[idx] = { ...next[idx], lines: [...next[idx].lines, { id: nid(), type: 'output', text: result.stdout }], running: false }
              return next
            })
          } else {
            setTerminals((prev) => {
              const next = [...prev]
              const idx = termIdx < next.length ? termIdx : 0
              next[idx] = { ...next[idx], running: false }
              return next
            })
          }
        } else {
          const errLines: TerminalLine[] = [{ id: nid(), type: 'error', text: result.error || '命令执行失败' }]
          if (result.stderr) errLines.push({ id: nid(), type: 'error', text: result.stderr })
          setTerminals((prev) => {
            const next = [...prev]
            const idx = termIdx < next.length ? termIdx : 0
            next[idx] = { ...next[idx], lines: [...next[idx].lines, ...errLines], running: false }
            return next
          })
        }
      } catch (err: any) {
        setTerminals((prev) => {
          const next = [...prev]
          const idx = termIdx < next.length ? termIdx : 0
          next[idx] = { ...next[idx], lines: [...next[idx].lines, { id: nid(), type: 'error', text: err?.message || String(err) }], running: false }
          return next
        })
      }
      inputRef.current?.focus()
    },
    [activeIdx],
  )

  // ── Key handlers ──
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!active) return
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        execute(active.input)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (active.history.length === 0) return
        const nextIdx = active.historyIdx < active.history.length - 1 ? active.historyIdx + 1 : 0
        patchActive({ historyIdx: nextIdx, input: active.history[nextIdx] })
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (active.historyIdx <= 0) {
          patchActive({ historyIdx: -1, input: '' })
          return
        }
        const nextIdx = active.historyIdx - 1
        patchActive({ historyIdx: nextIdx, input: active.history[nextIdx] })
        return
      }
    },
    [active, execute, patchActive],
  )

  // ── Tab management ──
  const addTerminal = useCallback(() => {
    window.electronAPI.getCwd().then((cwd) => {
      setTerminals((prev) => [...prev, createTerm(cwd)])
      setActiveIdx((prev) => prev + 1)
      setTimeout(() => inputRef.current?.focus(), 0)
    })
  }, [])

  const closeTerminal = useCallback(
    (idx: number) => {
      if (terminals.length <= 1) return
      setTerminals((prev) => prev.filter((_, i) => i !== idx))
      setActiveIdx((prev) => {
        if (idx < prev) return prev - 1
        if (idx === prev) return Math.max(0, prev - 1)
        return prev
      })
    },
    [terminals.length],
  )

  const switchTerminal = useCallback((idx: number) => {
    setActiveIdx(idx)
    setTimeout(() => inputRef.current?.focus(), 0)
  }, [])

  // ── Render ──
  if (!active) {
    return (
      <div className="dialog-right-panel" style={{ width }}>
        <div className="rp-terminal-output" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.2)' }}>
          初始化中...
        </div>
      </div>
    )
  }

  return (
    <div className="dialog-right-panel" style={{ width }}>
      {/* Resize handle */}
      <div className="rp-resize-handle" onMouseDown={handleResizeMouseDown} />

      {/* Terminal tabs */}
      <div className="rp-tabs" ref={tabsRef}>
        {terminals.map((t, i) => (
          <div
            key={t.id}
            ref={(el) => { tabRefs.current[i] = el }}
            className={`rp-tab${i === activeIdx ? ' active' : ''}`}
            onClick={() => switchTerminal(i)}
          >
            <span className="rp-tab-name">{t.name} {i + 1}</span>
            {terminals.length > 1 && (
              <button className="rp-tab-close" onClick={(e) => { e.stopPropagation(); closeTerminal(i) }} onMouseDown={(e) => e.stopPropagation()}>
                ×
              </button>
            )}
          </div>
        ))}
        <button className="rp-tab-add" onClick={addTerminal} title="新增终端">
          +
        </button>
        <div className="rp-tab-indicator" style={{ left: indicator.left, width: indicator.width }} />
      </div>

      {/* Output */}
      <div className="rp-terminal-output" ref={outputRef}>
        {active.lines.length === 0 ? (
          <div className="rp-terminal-empty">
            输入命令开始执行（如 <span className="rp-terminal-code">git status</span>）
          </div>
        ) : (
          active.lines.map((line) => (
            <div key={line.id} className={`rp-terminal-line rp-terminal-${line.type}`} style={{ userSelect: 'text' }}>
              {line.text}
            </div>
          ))
        )}
      </div>

      {/* Input row */}
      <div className="rp-terminal-input-row">
        <span className="rp-terminal-prompt" title={active.cwd}>{active.cwd}&gt;</span>
        <textarea
          ref={inputRef}
          className="rp-terminal-input"
          value={active.input}
          onChange={(e) => patchActive({ input: e.target.value })}
          onKeyDown={handleKeyDown}
          placeholder={active.running ? '执行中...' : '输入命令，Enter 执行'}
          disabled={active.running}
          rows={1}
          autoFocus
        />
        {active.running && <span className="rp-terminal-spinner">◌</span>}
      </div>
    </div>
  )
}
