import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { pomodoroService, type PomodoroState, type TimerMode } from '../../services/pomodoroService'
import {
  pomodoroStorage,
  type PomodoroRecord,
  formatDuration,
  todayDateStr,
} from '../../services/pomodoroStorage'
import './Pomodoro.css'

type Tab = 'timer' | 'stats'

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** Format a Date object to YYYY-MM-DD. */
function toDateStr(d: Date): string {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** Parse YYYY-MM-DD to local Date at noon (avoids timezone date shift). */
function parseDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0)
}

/** Return a human label like "2026年6月13日 周六" */
function formatDateLabel(dateStr: string): string {
  const d = parseDate(dateStr)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}`
}

export function Pomodoro({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<PomodoroState>(pomodoroService.state)
  const [step, setStep] = useState<1 | 5>(1)
  const [tab, setTab] = useState<Tab>('timer')
  const [records, setRecords] = useState<PomodoroRecord[]>([])
  const [tagInput, setTagInput] = useState(pomodoroService.currentTag)
  const [statsDate, setStatsDate] = useState(todayDateStr())

  useEffect(() => {
    return pomodoroService.subscribe(setState)
  }, [])

  /* ─── state destructuring (early — used in effects below) ─── */
  const { mode, phase, status, remaining, total } = state

  /** Load work records for a given date from disk. */
  const loadForDate = useCallback(async (date: string) => {
    const all = await pomodoroStorage.getByDate(date)
    setRecords(all.filter((r) => r.phase === 'work'))
  }, [])

  // Refresh when switching to stats tab or changing statsDate
  useEffect(() => {
    if (tab === 'stats') loadForDate(statsDate)
  }, [tab, statsDate, loadForDate])

  // Auto-refresh when a work session finishes while on stats tab
  useEffect(() => {
    if (status === 'done' && phase === 'work' && tab === 'stats') {
      loadForDate(statsDate)
    }
  }, [status, phase, tab, statsDate, loadForDate])

  /* ─── date navigation ─── */
  const goPrevDay = () => {
    const d = parseDate(statsDate)
    d.setDate(d.getDate() - 1)
    setStatsDate(toDateStr(d))
  }
  const goNextDay = () => {
    const d = parseDate(statsDate)
    d.setDate(d.getDate() + 1)
    setStatsDate(toDateStr(d))
  }
  const isToday = statsDate === todayDateStr()

  /* ─── drag window ─── */
  const lastScreenRef = useRef({ x: 0, y: 0 })
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    // Don't initiate drag when interacting with inputs/buttons
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
    if (target.closest('button')) return
    if (target.closest('.pomodoro-session-click')) return
    if (target.closest('.pomodoro-session-del')) return

    lastScreenRef.current = { x: e.screenX, y: e.screenY }
    let dragged = false
    const onMove = (ev: PointerEvent) => {
      const dx = ev.screenX - lastScreenRef.current.x
      const dy = ev.screenY - lastScreenRef.current.y
      if (!dragged && Math.abs(dx) < 5 && Math.abs(dy) < 5) return
      dragged = true
      lastScreenRef.current = { x: ev.screenX, y: ev.screenY }
      window.electronAPI?.moveWindowBy(dx, dy)
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  /* ─── session interaction ─── */
  const handleSessionClick = (r: PomodoroRecord) => {
    pomodoroService.setCurrentTag(r.tag)
    pomodoroService.setWorkMinutes(Math.round(r.duration / 60))
    setTagInput(r.tag)
    setTab('timer')
  }

  const handleDeleteRecord = async (id: string) => {
    await pomodoroStorage.deleteRecord(id)
    loadForDate(statsDate)
  }

  /* ─── ring chart helpers ─── */
  const totalFocusSeconds = records.reduce((sum, r) => sum + r.duration, 0)
  const totalFocusMinutes = Math.round(totalFocusSeconds / 60)
  const sessionsCount = records.length

  const TAG_COLORS = [
    '#f97316', '#60a5fa', '#a78bfa', '#34d399',
    '#f472b6', '#facc15', '#fb923c', '#818cf8',
    '#2dd4bf', '#e879f9',
  ]
  const tagColor = (() => {
    const cache = new Map<string, string>()
    let idx = 0
    return (tag: string): string => {
      if (cache.has(tag)) return cache.get(tag)!
      const c = TAG_COLORS[idx % TAG_COLORS.length]
      idx++
      cache.set(tag, c)
      return c
    }
  })()

  // Group records by tag and build segments
  const tagTotals = new Map<string, number>()
  records.forEach((r) => {
    tagTotals.set(r.tag, (tagTotals.get(r.tag) || 0) + r.duration)
  })
  interface RingSegment { tag: string; color: string; seconds: number; pct: number }
  const segments: RingSegment[] = Array.from(tagTotals.entries())
    .map(([tag, seconds]) => ({ tag, color: tagColor(tag), seconds, pct: totalFocusSeconds > 0 ? seconds / totalFocusSeconds : 0 }))
    .sort((a, b) => b.pct - a.pct)

  /* ─── derived state ─── */
  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  const timeStr = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  const progress = 1 - remaining / total
  const canAdjust = status === 'idle'

  /* ─── SVG ring (multi-segment donut) ─── */
  const RING_R = 38
  const CX = 55, CY = 55

  /** Build an SVG arc path for one donut segment. */
  function ringArc(startPct: number, endPct: number): string {
    const startRad = ((startPct * 360 - 90) * Math.PI) / 180
    const endRad = ((endPct * 360 - 90) * Math.PI) / 180
    const x1 = CX + RING_R * Math.cos(startRad)
    const y1 = CY + RING_R * Math.sin(startRad)
    const x2 = CX + RING_R * Math.cos(endRad)
    const y2 = CY + RING_R * Math.sin(endRad)
    const large = endPct - startPct > 0.5 ? 1 : 0
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${RING_R} ${RING_R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
  }

  // Compute cumulative percentages for segments
  let cumul = 0
  const segmentArcs = segments.map((seg) => {
    const start = cumul
    cumul += seg.pct
    return { ...seg, start, end: cumul }
  })

  return (
    <div className="pomodoro-fixed-center">
      <motion.div
        className="pomodoro-card"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.15 }}
        onPointerDown={handlePointerDown}
      >
        {/* ─── Tab bar ─── */}
        <div className="pomodoro-tab-bar">
          <button
            className={`pomodoro-tab ${tab === 'timer' ? 'active' : ''}`}
            onClick={() => setTab('timer')}
          >
            🍅 计时
          </button>
          <button
            className={`pomodoro-tab ${tab === 'stats' ? 'active' : ''}`}
            onClick={() => setTab('stats')}
          >
            📊 统计
          </button>
          <button className="pomodoro-card-close" onClick={onClose}>✕</button>
        </div>

        <AnimatePresence mode="wait">
          {tab === 'timer' ? (
            <motion.div
              key="timer"
              className="pomodoro-tab-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              {/* ─── Mode toggle ─── */}
              <div className="pomodoro-mode-toggle">
                <button
                  className={`pomodoro-mode-btn${mode === 'countdown' ? ' active' : ''}`}
                  onClick={() => pomodoroService.setMode('countdown')}
                >
                  🍅 倒计时
                </button>
                <button
                  className={`pomodoro-mode-btn${mode === 'stopwatch' ? ' active' : ''}`}
                  onClick={() => pomodoroService.setMode('stopwatch')}
                >
                  ⏱ 正计时
                </button>
              </div>

              {/* ─── Tag input (idle state) ─── */}
              {status === 'idle' && (mode === 'stopwatch' || phase === 'work') && (
                <div className="pomodoro-tag-section">
                  <input
                    className="pomodoro-tag-input"
                    placeholder="工作"
                    value={tagInput}
                    onChange={(e) => {
                      setTagInput(e.target.value)
                      pomodoroService.setCurrentTag(e.target.value.trim() || '工作')
                    }}
                    onFocus={(e) => e.target.select()}
                  />
                </div>
              )}

              {/* ─── Time digits + adjust (countdown only) ─── */}
              <div className="pomodoro-time-row">
                <div className="pomodoro-card-time">{timeStr}</div>
                {mode === 'countdown' && canAdjust && (
                  <div className="pomodoro-adjust-stack">
                    <button className="pomodoro-adjust-btn" onClick={() => pomodoroService.adjustTime(step)} title={`加 ${step} 分钟`}>▲</button>
                    <button className="pomodoro-step-toggle" onClick={() => setStep((s) => (s === 1 ? 5 : 1))} title="切换步长">{step}分</button>
                    <button className="pomodoro-adjust-btn" onClick={() => pomodoroService.adjustTime(-step)} title={`减 ${step} 分钟`}>▼</button>
                  </div>
                )}
              </div>

              {/* ─── Progress bar (countdown only) ─── */}
              {mode === 'countdown' && (
                <div className="pomodoro-card-bar-track">
                  <motion.div
                    className="pomodoro-card-bar-fill"
                    style={{
                      background: phase === 'work'
                        ? (status === 'done' ? '#4ade80' : '#f97316')
                        : '#60a5fa',
                    }}
                    animate={{ width: `${progress * 100}%` }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                  />
                </div>
              )}

              <div className="pomodoro-card-status">
                {mode === 'stopwatch' ? (
                  status === 'idle' ? '准备就绪' : status === 'running' ? `进行中 ${timeStr}` : '已暂停'
                ) : (
                  status === 'idle' ? '准备就绪' : status === 'running' ? '进行中' : status === 'paused' ? '已暂停' : phase === 'work' ? '时间到 🎉' : '休息结束'
                )}
              </div>

              <div className="pomodoro-card-actions">
                {mode === 'stopwatch' ? (
                  <>
                    {status === 'running' ? (
                      <>
                        <button className="pomodoro-card-btn pomodoro-card-btn-pause" onClick={() => pomodoroService.pause()}>暂停</button>
                        <button className="pomodoro-card-btn pomodoro-card-btn-stop" onClick={() => pomodoroService.stop()}>停止</button>
                      </>
                    ) : status === 'paused' ? (
                      <>
                        <button className="pomodoro-card-btn pomodoro-card-btn-start" onClick={() => pomodoroService.start()}>▶ 继续</button>
                        <button className="pomodoro-card-btn pomodoro-card-btn-stop" onClick={() => pomodoroService.stop()}>停止</button>
                        <button className="pomodoro-card-btn pomodoro-card-btn-reset" onClick={() => pomodoroService.reset()}>↺ 重置</button>
                      </>
                    ) : (
                      <button className="pomodoro-card-btn pomodoro-card-btn-start" onClick={() => pomodoroService.start()}>▶ 开始</button>
                    )}
                  </>
                ) : (
                  <>
                    {status === 'running' ? (
                      <button className="pomodoro-card-btn pomodoro-card-btn-pause" onClick={() => pomodoroService.pause()}>暂停</button>
                    ) : (
                      <button className="pomodoro-card-btn pomodoro-card-btn-start" onClick={() => pomodoroService.start()} disabled={status === 'done'}>
                        ▶ {status === 'paused' ? '继续' : '开始'}
                      </button>
                    )}
                    <button className="pomodoro-card-btn pomodoro-card-btn-reset" onClick={() => pomodoroService.reset()}>↺ 重置</button>
                    <button className="pomodoro-card-btn pomodoro-card-btn-switch" onClick={() => pomodoroService.switchPhase()}>
                      {phase === 'work' ? '休息' : '工作'}
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="stats"
              className="pomodoro-tab-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              {/* ─── Date navigation ─── */}
              <div className="pomodoro-date-nav">
                <button className="pomodoro-date-arrow" onClick={goPrevDay}>‹</button>
                <span className="pomodoro-date-label">{formatDateLabel(statsDate)}</span>
                <button className="pomodoro-date-arrow" onClick={goNextDay} disabled={isToday}>›</button>
                {!isToday && (
                  <button className="pomodoro-date-today" onClick={() => setStatsDate(todayDateStr())}>今天</button>
                )}
              </div>

              {/* ─── Ring chart (multi-tag) ─── */}
              <div className="pomodoro-stats-ring-wrap">
                <svg width={110} height={110} viewBox="0 0 110 110" className="pomodoro-ring-svg">
                  {/* Background ring */}
                  <circle
                    cx={CX} cy={CY} r={RING_R}
                    fill="none"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="8"
                  />
                  {/* Tag segments */}
                  {segmentArcs.length > 0 ? (
                    segmentArcs.map((seg, i) => (
                      <path
                        key={seg.tag}
                        d={ringArc(seg.start, seg.end)}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="8"
                        strokeLinecap="butt"
                      />
                    ))
                  ) : (
                    // Empty state: faint full ring
                    <circle
                      cx={CX} cy={CY} r={RING_R}
                      fill="none"
                      stroke="rgba(255,255,255,0.04)"
                      strokeWidth="8"
                    />
                  )}
                </svg>
                <div className="pomodoro-ring-center">
                  <span className="pomodoro-ring-minutes">{totalFocusMinutes}</span>
                  <span className="pomodoro-ring-label">分钟</span>
                </div>
              </div>

              {/* ─── Tag legend ─── */}
              {segmentArcs.length > 1 && (
                <div className="pomodoro-ring-legend">
                  {segmentArcs.map((seg) => (
                    <span key={seg.tag} className="pomodoro-legend-item">
                      <span className="pomodoro-legend-dot" style={{ background: seg.color }} />
                      <span className="pomodoro-legend-tag">{seg.tag}</span>
                      <span className="pomodoro-legend-pct">{Math.round(seg.pct * 100)}%</span>
                    </span>
                  ))}
                </div>
              )}

              {/* ─── Summary ─── */}
              <div className="pomodoro-stats-summary">
                <span>专注 {totalFocusMinutes} 分钟 · {sessionsCount} 个番茄</span>
              </div>

              {/* ─── Session list ─── */}
              <div className="pomodoro-session-list">
                {records.length === 0 ? (
                  <div className="pomodoro-session-empty">暂无记录</div>
                ) : (
                  [...records].reverse().map((r) => (
                    <div key={r.id} className="pomodoro-session-item">
                      <button className="pomodoro-session-click" onClick={() => handleSessionClick(r)} title="使用此标签和时长">
                        <span className="pomodoro-session-tag">{r.tag}</span>
                        <span className="pomodoro-session-duration">{formatDuration(r.duration)}</span>
                        <span className="pomodoro-session-time">
                          {new Date(r.completedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </button>
                      <button className="pomodoro-session-del" onClick={() => handleDeleteRecord(r.id)} title="删除记录">✕</button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
