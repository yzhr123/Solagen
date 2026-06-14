import { useState, useEffect, useCallback, useRef } from 'react'
import { motion } from 'framer-motion'
import { taskStorage, type TaskItem, makeTaskId } from '../../services/taskStorage'
import { pomodoroService } from '../../services/pomodoroService'
import { useOrbStore } from '../../store/orbStore'
import './Task.css'

type Tab = 'todo' | 'done'

export function Task({ onClose }: { onClose: () => void }) {
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('todo')
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null)
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const editInputRef = useRef<HTMLInputElement>(null)
  const addingRef = useRef(false)

  // ─── Load tasks from disk ─────────────────────
  const loadTasks = useCallback(async () => {
    setLoading(true)
    const all = await taskStorage.getAll()
    setTasks(all)
    setLoading(false)
  }, [])

  useEffect(() => {
    loadTasks()
  }, [loadTasks])

  // ─── Focus input on mount ─────────────────────
  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 100)
  }, [])

  // ─── Focus edit input when editing starts ─────
  useEffect(() => {
    if (editId) editInputRef.current?.focus()
  }, [editId])

  // ─── Add task ─────────────────────────────────
  const handleAdd = useCallback(async () => {
    if (addingRef.current) return
    const title = input.trim()
    if (!title) return
    addingRef.current = true
    const task: TaskItem = {
      id: makeTaskId(),
      title,
      completed: false,
      createdAt: Date.now(),
    }
    try {
      await taskStorage.add(task)
      setInput('')
      setTasks((prev) => prev.some((t) => t.id === task.id) ? prev : [...prev, task])
      setTab('todo')
      setTimeout(() => inputRef.current?.focus(), 0)
    } finally {
      addingRef.current = false
    }
  }, [input])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleAdd()
      }
    },
    [handleAdd],
  )

  // ─── Toggle task (optimistic, auto-archive) ───
  const handleToggle = useCallback(
    async (id: string) => {
      const prev = tasks.find((t) => t.id === id)
      if (!prev) return
      const completed = !prev.completed
      setTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, completed, completedAt: completed ? Date.now() : undefined }
            : t,
        ),
      )
      const result = await taskStorage.toggle(id)
      if (!result) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id
              ? { ...t, completed: !completed, completedAt: completed ? undefined : Date.now() }
              : t,
          ),
        )
      }
    },
    [tasks],
  )

  // ─── Delete with confirmation ─────────────────
  const handleDeleteClick = useCallback(
    (id: string) => {
      if (confirmDelId === id) {
        if (confirmTimer.current) clearTimeout(confirmTimer.current)
        confirmTimer.current = null
        setConfirmDelId(null)
        taskStorage.delete(id)
        setTasks((prev) => prev.filter((t) => t.id !== id))
      } else {
        setConfirmDelId(id)
        if (confirmTimer.current) clearTimeout(confirmTimer.current)
        confirmTimer.current = setTimeout(() => {
          setConfirmDelId(null)
          confirmTimer.current = null
        }, 2500)
      }
    },
    [confirmDelId],
  )

  useEffect(() => {
    return () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current)
    }
  }, [])

  // ─── Double-click to edit ─────────────────────
  const handleDoubleClick = useCallback((task: TaskItem) => {
    setEditId(task.id)
    setEditValue(task.title)
  }, [])

  const handleEditConfirm = useCallback(async () => {
    const id = editId
    if (!id) return
    const title = editValue.trim()
    if (title) {
      await taskStorage.update(id, { title })
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)))
    }
    setEditId(null)
    setEditValue('')
  }, [editId, editValue])

  const handleEditKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); handleEditConfirm() }
      if (e.key === 'Escape') { setEditId(null); setEditValue('') }
    },
    [handleEditConfirm],
  )

  // ─── Start pomodoro for a task ────────────────
  const handleStartPomodoro = useCallback((task: TaskItem) => {
    pomodoroService.clearTask()
    pomodoroService.setCurrentTag(task.title)
    pomodoroService.setCurrentTask(task.id, task.title)
    useOrbStore.getState().setMode('pomodoro')
  }, [])

  // ─── Drag window ──────────────────────────────
  const lastScreenRef = useRef({ x: 0, y: 0 })
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT') return
    if (target.closest('button')) return
    if (target.closest('.task-item')) return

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

  const todoList = tasks.filter((t) => !t.completed)
  const doneList = tasks.filter((t) => t.completed)
  const displayList = tab === 'todo' ? todoList : doneList

  return (
    <div className="pomodoro-fixed-center">
      <motion.div
        className="task-card"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.15 }}
        onPointerDown={handlePointerDown}
      >
        {/* ─── Header ─── */}
        <div className="task-header">
          <span className="task-header-title">📋 任务</span>
          <button className="pomodoro-card-close" onClick={onClose}>✕</button>
        </div>

        {/* ─── Add task input ─── */}
        <div className="task-input-row">
          <input
            ref={inputRef}
            className="task-input"
            placeholder="添加任务，Enter 确认"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button className="task-add-btn" onClick={handleAdd} disabled={!input.trim()}>+</button>
        </div>

        {/* ─── Tab bar ─── */}
        <div className="task-tab-bar">
          <button
            className={`task-tab${tab === 'todo' ? ' active' : ''}`}
            onClick={() => setTab('todo')}
          >
            📋 待完成 {todoList.length > 0 && `(${todoList.length})`}
          </button>
          <button
            className={`task-tab${tab === 'done' ? ' active' : ''}`}
            onClick={() => setTab('done')}
          >
            ✅ 已完成 {doneList.length > 0 && `(${doneList.length})`}
          </button>
        </div>

        {/* ─── Task list ─── */}
        <div className="task-list">
          {loading ? (
            <div className="task-empty">加载中...</div>
          ) : displayList.length === 0 ? (
            <div className="task-empty">{tab === 'todo' ? '暂无待办任务' : '暂无已完成任务'}</div>
          ) : (
            displayList.map((task) => (
              <div
                key={task.id}
                className={`task-item${task.completed ? ' completed' : ''}${confirmDelId === task.id ? ' confirm-delete' : ''}`}
              >
                <button
                  className="task-checkbox"
                  onClick={() => handleToggle(task.id)}
                  title={task.completed ? '标记未完成' : '标记完成'}
                >
                  {task.completed && <span className="task-checkmark">✓</span>}
                </button>

                {editId === task.id ? (
                  <input
                    ref={editInputRef}
                    className="task-edit-input"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    onBlur={handleEditConfirm}
                  />
                ) : (
                  <span className="task-title" onDoubleClick={() => handleDoubleClick(task)}>
                    {task.title}
                  </span>
                )}

                {!task.completed && (
                  <button
                    className="task-pomo-btn"
                    onClick={() => handleStartPomodoro(task)}
                    title="开始番茄钟"
                  >
                    🍅
                  </button>
                )}

                <button
                  className="task-del-btn"
                  onClick={() => handleDeleteClick(task.id)}
                  title={confirmDelId === task.id ? '再点一次确认删除' : '删除任务'}
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>

        {/* ─── Footer summary ─── */}
        {!loading && tasks.length > 0 && (
          <div className="task-footer">
            {doneList.length}/{tasks.length} 已完成
          </div>
        )}
      </motion.div>
    </div>
  )
}
