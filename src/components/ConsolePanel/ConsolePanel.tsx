import { useCallback, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useChatStore } from '../../store/chatStore'
import { useScheduleStore, type RepeatMode } from '../../store/scheduleStore'
import { useOrbStore } from '../../store/orbStore'
import { MemoriesPanel } from '../MemoriesPanel/MemoriesPanel'
import { SkillsPanel } from '../SkillsPanel/SkillsPanel'
import { GeneratedFilesPanel } from '../GeneratedFilesPanel/GeneratedFilesPanel'
import './ConsolePanel.css'

type ConsoleTab = 'conversations' | 'schedules' | 'memories' | 'skills' | 'generated'

export function ConsolePanel() {
  const { conversations, activeConvId, switchConversation, createConversation, deleteConversation } =
    useChatStore()
  const { mode, setMode } = useOrbStore()
  const {
    schedules,
    addSchedule,
    deleteSchedule,
    toggleEnabled,
  } = useScheduleStore()

  const [tab, setTab] = useState<ConsoleTab>('conversations')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const dragOrigin = useRef<{ screenX: number; screenY: number } | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [schedTitle, setSchedTitle] = useState('')
  const [schedMsg, setSchedMsg] = useState('')
  const [schedDate, setSchedDate] = useState('')
  const [schedTime, setSchedTime] = useState('')
  const [schedRepeat, setSchedRepeat] = useState<RepeatMode>('none')

  const convList = Object.values(conversations)
  convList.sort((a, b) => b.createdAt - a.createdAt)

  const scheduleList = Object.values(schedules)
  scheduleList.sort((a, b) => a.triggerAt - b.triggerAt)

  const handleClose = useCallback(() => {
    setMode('idle')
    setConfirmDelete(null)
    setShowForm(false)
  }, [setMode])

  const handleNewConv = useCallback(() => {
    const id = createConversation()
    switchConversation(id)
    setMode('idle')
  }, [createConversation, switchConversation, setMode])

  const handleSelectConv = useCallback(
    (id: string) => {
      switchConversation(id)
      setMode('idle')
    },
    [switchConversation, setMode],
  )

  const handleDeleteConv = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.stopPropagation()
      if (confirmDelete === id) {
        deleteConversation(id)
        setConfirmDelete(null)
      } else {
        setConfirmDelete(id)
      }
    },
    [confirmDelete, deleteConversation],
  )

  const handleDeleteSched = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    deleteSchedule(id)
  }, [deleteSchedule])

  const handleAddSchedule = useCallback(() => {
    if (!schedTitle.trim() || !schedDate || !schedTime) return
    const triggerAt = new Date(`${schedDate}T${schedTime}`).getTime()
    if (isNaN(triggerAt)) return
    addSchedule(schedTitle.trim(), schedMsg.trim() || schedTitle.trim(), triggerAt, schedRepeat)
    setSchedTitle('')
    setSchedMsg('')
    setSchedDate('')
    setSchedTime('')
    setSchedRepeat('none')
    setShowForm(false)
  }, [schedTitle, schedMsg, schedDate, schedTime, schedRepeat, addSchedule])

  const handleHeaderPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return
    dragOrigin.current = { screenX: e.screenX, screenY: e.screenY }
    const handleMove = (ev: PointerEvent) => {
      if (!dragOrigin.current) return
      const dx = ev.screenX - dragOrigin.current.screenX
      const dy = ev.screenY - dragOrigin.current.screenY
      dragOrigin.current = { screenX: ev.screenX, screenY: ev.screenY }
      window.electronAPI?.moveWindowBy(dx, dy)
    }
    const handleUp = () => {
      dragOrigin.current = null
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }, [])

  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  const fmtRepeat = (r: RepeatMode) => {
    switch (r) {
      case 'hourly': return '每小时'
      case 'daily': return '每天'
      case 'weekly': return '每周'
      default: return '单次'
    }
  }

  return (
    <AnimatePresence>
      {mode === 'console' && (
        <motion.div
          className="console-panel-full"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
        >
          <div className="console-header" onPointerDown={handleHeaderPointerDown}>
            <span className="console-header-title">控制台</span>
            <div className="console-header-actions">
              <button className="console-btn" onClick={handleClose}>✕</button>
            </div>
          </div>

          {/* Tab bar */}
          <div className="console-tabs">
            <button
              className={`console-tab ${tab === 'conversations' ? 'active' : ''}`}
              onClick={() => setTab('conversations')}
            >对话</button>
            <button
              className={`console-tab ${tab === 'schedules' ? 'active' : ''}`}
              onClick={() => setTab('schedules')}
            >定时任务</button>
            <button
              className={`console-tab ${tab === 'memories' ? 'active' : ''}`}
              onClick={() => setTab('memories')}
            >记忆</button>
            <button
              className={`console-tab ${tab === 'skills' ? 'active' : ''}`}
              onClick={() => setTab('skills')}
            >技能</button>
            <button
              className={`console-tab ${tab === 'generated' ? 'active' : ''}`}
              onClick={() => setTab('generated')}
            >生成文件</button>
          </div>

          {/* ── Conversations tab ──────────────────────── */}
          {tab === 'conversations' && (
            <div className="console-list">
              <div className="console-list-header">
                <span>{convList.length} 个对话</span>
                <button className="console-btn primary" onClick={handleNewConv}>✚ 新对话</button>
              </div>
              {convList.length === 0 ? (
                <div className="console-empty">
                  <div className="console-empty-icon">💬</div>
                  <div>还没有对话</div>
                  <button className="console-btn primary" onClick={handleNewConv}>创建第一个对话</button>
                </div>
              ) : (
                convList.map((conv) => (
                  <div
                    key={conv.id}
                    className={`console-conv-item ${conv.id === activeConvId ? 'active' : ''}`}
                    onClick={() => handleSelectConv(conv.id)}
                  >
                    <div className="console-conv-info">
                      <div className="console-conv-title">{conv.title}</div>
                      <div className="console-conv-meta">
                        {conv.messages.length} 条 · {fmtTime(conv.createdAt)}
                        {conv.id === activeConvId && ' · 当前'}
                      </div>
                    </div>
                    <button
                      className="console-conv-del"
                      onClick={(e) => handleDeleteConv(e, conv.id)}
                      title={confirmDelete === conv.id ? '确认删除' : '删除'}
                    >
                      {confirmDelete === conv.id ? '确认?' : '✕'}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Memories tab ────────────────────────────── */}
          {tab === 'memories' && <MemoriesPanel />}

          {/* ── Skills tab ──────────────────────────────── */}
          {tab === 'skills' && <SkillsPanel />}

          {/* ── Generated files tab ────────────────────── */}
          {tab === 'generated' && <GeneratedFilesPanel />}

          {/* ── Schedules tab ──────────────────────────── */}
          {tab === 'schedules' && (
            <div className="console-list">
              <div className="console-list-header">
                <span>{scheduleList.length} 个任务</span>
                <button className="console-btn primary" onClick={() => setShowForm(true)}>✚ 新建</button>
              </div>

              {showForm && (
                <div className="sched-form">
                  <input className="sched-input" placeholder="任务标题" value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} />
                  <input className="sched-input" placeholder="消息内容（选填，默认用标题）" value={schedMsg} onChange={(e) => setSchedMsg(e.target.value)} />
                  <div className="sched-row">
                    <input className="sched-input sched-date" type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} />
                    <input className="sched-input sched-time" type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} />
                  </div>
                  <div className="sched-row">
                    <select className="sched-input sched-select" value={schedRepeat} onChange={(e) => setSchedRepeat(e.target.value as RepeatMode)}>
                      <option value="none">单次</option>
                      <option value="hourly">每小时</option>
                      <option value="daily">每天</option>
                      <option value="weekly">每周</option>
                    </select>
                    <div className="sched-form-actions">
                      <button className="console-btn" onClick={() => setShowForm(false)}>取消</button>
                      <button className="console-btn primary" onClick={handleAddSchedule}>添加</button>
                    </div>
                  </div>
                </div>
              )}

              {scheduleList.length === 0 && !showForm ? (
                <div className="console-empty">
                  <div className="console-empty-icon">⏰</div>
                  <div>没有定时任务</div>
                  <button className="console-btn primary" onClick={() => setShowForm(true)}>创建第一个任务</button>
                </div>
              ) : (
                scheduleList.map((s) => (
                  <div key={s.id} className={`sched-item ${!s.enabled ? 'sched-disabled' : ''}`}>
                    <div className="sched-info" onClick={() => toggleEnabled(s.id)}>
                      <div className="sched-title">
                        <span className={`sched-status ${s.enabled ? (s.triggerAt <= Date.now() ? 'overdue' : 'active') : 'disabled'}`} />
                        {s.title}
                      </div>
                      <div className="sched-meta">
                        {fmtTime(s.triggerAt)} · {fmtRepeat(s.repeat)}
                        {!s.enabled && ' · 已停用'}
                        {s.lastTriggered && ` · 上次触发 ${fmtTime(s.lastTriggered)}`}
                      </div>
                    </div>
                    <button className="console-conv-del" onClick={(e) => handleDeleteSched(e, s.id)} title="删除">✕</button>
                  </div>
                ))
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
