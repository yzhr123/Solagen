import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useSkillStore } from '../../store/skillStore'
import './InputPanel.css'

interface InputPanelProps {
  onSend: (text: string) => void
  onClose: () => void
}

export function InputPanel({ onSend, onClose }: InputPanelProps) {
  const [text, setText] = useState('')
  const [focusedIdx, setFocusedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const skillsMap = useSkillStore((s) => s.skills)
  const allSkills = useMemo(
    () => Object.values(skillsMap).sort((a, b) => b.createdAt - a.createdAt),
    [skillsMap],
  )

  // Detect slash command: /skill or /skills
  const showSkillList = useMemo(() => {
    const t = text.trim()
    return t === '/' || t === '/skill' || t === '/skills'
  }, [text])

  // Reset focus index when list appears / skills change
  useEffect(() => {
    setFocusedIdx(0)
  }, [showSkillList, allSkills.length])

  // Scroll focused item into view
  useEffect(() => {
    if (!showSkillList || !listRef.current) return
    const item = listRef.current.children[focusedIdx + 1] as HTMLElement | undefined  // +1 for header
    item?.scrollIntoView({ block: 'nearest' })
  }, [focusedIdx, showSkillList])

  const rehydrate = useSkillStore((s) => s.hydrate)
  useEffect(() => {
    if (showSkillList) rehydrate()
  }, [showSkillList, rehydrate])

  const handlePickSkill = useCallback((name: string) => {
    setText(`/skill ${name} `)
    inputRef.current?.focus()
  }, [])

  // Auto-focus when mounted
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 100)
    return () => clearTimeout(t)
  }, [])

  // Escape to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const handleSend = useCallback(() => {
    const trimmed = text.trim()
    if (!trimmed) return
    onSend(trimmed)
    setText('')
    inputRef.current?.focus()
  }, [text, onSend])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (showSkillList && allSkills.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setFocusedIdx((i) => (i + 1) % allSkills.length)
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setFocusedIdx((i) => (i - 1 + allSkills.length) % allSkills.length)
          return
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          handlePickSkill(allSkills[focusedIdx].name)
          return
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleSend()
      }
    },
    [showSkillList, allSkills, focusedIdx, handleSend, handlePickSkill],
  )

  return (
    <AnimatePresence>
      <motion.div
        className="input-panel"
        initial={{ opacity: 0, y: -10, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.95 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      >
        {/* ── Slash command popup ──────────────────────── */}
        {showSkillList && allSkills.length > 0 && (
          <motion.div
            className="sk-slash-popup"
            ref={listRef}
            initial={{ opacity: 0, y: -6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.95 }}
            transition={{ duration: 0.15 }}
          >
            <div className="sk-slash-header">data/skills/ 下的技能</div>
            {allSkills.map((sk, i) => (
              <div
                key={sk.id}
                className={`sk-slash-item ${i === focusedIdx ? 'active' : ''}`}
                onClick={() => handlePickSkill(sk.name)}
                onMouseEnter={() => setFocusedIdx(i)}
              >
                <div className="sk-slash-item-left">
                  <span className={`sk-slash-dot ${sk.enabled ? 'on' : 'off'}`} />
                  <span className="sk-slash-name">{sk.name}</span>
                </div>
                {sk.description && (
                  <span className="sk-slash-desc">{sk.description}</span>
                )}
              </div>
            ))}
          </motion.div>
        )}

        {/* ── Input field + send button ───────────────── */}
        <div className="input-panel-field">
          <input
            ref={inputRef}
            className="input-panel-input"
            type="text"
            placeholder={showSkillList ? '点击技能名称查看…' : 'Type a message…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          <button
            className={`input-panel-send ${text.trim() ? 'has-text' : ''}`}
            onClick={handleSend}
            aria-label="Send"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>

        {/* Keyboard hint */}
        <span className="input-panel-hint">
          {showSkillList ? '↑↓ 选择 · Enter 确认 · Esc 关闭' : 'Enter to send · Esc to close'}
        </span>
      </motion.div>
    </AnimatePresence>
  )
}
