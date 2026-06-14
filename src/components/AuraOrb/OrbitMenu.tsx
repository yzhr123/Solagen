import { useState, useRef, useEffect, useCallback, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useAppModeStore } from '../../store/appModeStore'
import { useOrbStore } from '../../store/orbStore'
import { pomodoroService } from '../../services/pomodoroService'
import './OrbitMenu.css'

export interface OrbitActionDef {
  id: string
  label: string
  icon: ReactNode
}

const DEFAULT_ACTIONS: OrbitActionDef[] = [
  { id: 'chat',      label: '对话',   icon: '💭' },
  { id: 'memories',  label: '记忆',   icon: '💡' },
  { id: 'tasks',     label: '任务',   icon: '📋' },
  { id: 'pomodoro',  label: '番茄钟', icon: '🍅' },
  { id: 'store',     label: '商店',   icon: '🏬' },
]

interface OrbitMenuProps {
  /** Whether the orb is currently hovered (from orb's onMouseEnter) */
  orbHovered: boolean
  /** Diameter of the orb (px) */
  orbSize: number
  /** Whether the orb is being dragged — suppress menu during drag */
  isDragging?: boolean
  /** Override default actions */
  actions?: OrbitActionDef[]
  /** Called when a satellite ball is clicked */
  onAction?: (id: string) => void
  /** Called when orbital menu shows/hides (for window resize) */
  onVisibleChange?: (visible: boolean) => void
}

export function OrbitMenu({ orbHovered, orbSize, isDragging, actions, onAction, onVisibleChange }: OrbitMenuProps) {
  const [visible, setVisible] = useState(false)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [ballHovered, setBallHovered] = useState<string | null>(null)

  const isActive = (orbHovered && !isDragging) || ballHovered !== null

  useEffect(() => {
    // Immediately hide when dragging starts, no delay
    if (isDragging) {
      if (visible) setVisible(false)
      if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null }
      return
    }

    if (isActive) {
      if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null }
      if (!visible) setVisible(true)
    } else {
      leaveTimer.current = setTimeout(() => setVisible(false), 1500)
    }
    return () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    }
  }, [isActive, isDragging])

  useEffect(() => {
    onVisibleChange?.(visible)
  }, [visible])

  const items = actions ?? DEFAULT_ACTIONS
  const count = items.length
  const BALL_SIZE = 40
  const ORBIT_RADIUS = orbSize * 0.85 + BALL_SIZE * 0.6

  const handleBallClick = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (onAction) { onAction(id); return }

    if (id === 'pomodoro') {
      pomodoroService.clearTask()
      pomodoroService.setCurrentTag('工作')
      useOrbStore.getState().setMode('pomodoro')
      return
    }
    if (id === 'tasks') {
      useOrbStore.getState().setMode('task')
      return
    }

    const sm = useAppModeStore.getState()
    switch (id) {
      case 'chat':
        sm.setMode('dialog')
        break
      case 'store':
        sm.setDialogStoreMode(true)
        sm.setMode('dialog')
        break
      default:
        sm.setMode('dialog')
        break
    }
  }, [onAction])

  return (
    <div
      className="orbit-menu"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 0,
        height: 0,
        zIndex: 10,
        pointerEvents: 'none',
      }}
    >
      {/* Satellite balls */}
      <AnimatePresence>
        {visible && items.map((item, i) => {
          const angle = (i / count) * Math.PI * 2 - Math.PI / 2
          const tx = Math.cos(angle) * ORBIT_RADIUS
          const ty = Math.sin(angle) * ORBIT_RADIUS
          const isBallHov = ballHovered === item.id

          return (
            <motion.div
              key={item.id}
              className={`orbit-ball${isBallHov ? ' hovered' : ''}`}
              style={{
                position: 'absolute',
                width: BALL_SIZE,
                height: BALL_SIZE,
                marginLeft: -BALL_SIZE / 2,
                marginTop: -BALL_SIZE / 2,
                pointerEvents: 'auto',
                cursor: 'pointer',
              }}
              initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
              animate={{ opacity: 1, scale: 1, x: tx, y: ty }}
              exit={{ opacity: 0, scale: 0, x: 0, y: 0 }}
              transition={{
                delay: i * 0.04,
                type: 'spring',
                stiffness: 250,
                damping: 22,
                mass: 0.6,
              }}
              onClick={(e) => handleBallClick(item.id, e)}
              onMouseEnter={() => setBallHovered(item.id)}
              onMouseLeave={() => setBallHovered(null)}
              title={item.label}
            >
              <div className="orbit-ball-ring" />
              <div className="orbit-ball-glow" />
              {item.icon && <span className="orbit-ball-icon">{item.icon}</span>}
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
