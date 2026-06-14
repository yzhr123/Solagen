import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  motion,
  useMotionValue,
  useSpring,
  AnimatePresence,
  type SpringOptions,
} from 'framer-motion'

import { useOrbStore } from '../../store/orbStore'
import { useChatStore } from '../../store/chatStore'
import { useAppModeStore } from '../../store/appModeStore'
import { useActivityMonitor } from '../../hooks/useActivityMonitor'
import { useOrbAnimation } from '../../hooks/useOrbAnimation'
import { InputPanel } from '../InputPanel/InputPanel'
import { ChatBubble } from '../ChatBubble/ChatBubble'
import { sendChatMessage } from '../../services/api'
import type { UiStyle } from '../../types'
import { AppleLensFilter } from '../AppleLensFilter'
import { OrbitMenu } from './OrbitMenu'
import { Pomodoro } from '../Pomodoro/Pomodoro'
import { Task } from '../Task/Task'
import { pomodoroService } from '../../services/pomodoroService'

import './AuraOrb.css'

const TILT_SPRING: SpringOptions = { stiffness: 120, damping: 28, mass: 0.5 }

async function resizeWindow(h: number) {
  await new Promise((r) => requestAnimationFrame(r))
  window.electronAPI?.resize(300, h)
}

export function AuraOrb() {
  const { size, isHovered, isDragging, mode, setHovered, setMode, setDragging, uiStyle, setUiStyle } = useOrbStore()
  const { conversations, activeConvId, isExpanded: chatExpanded, isLoading, setExpanded, createConversation } = useChatStore()
  const activity = useActivityMonitor()
  const animParams = useOrbAnimation(activity.level)

  const orbRef = useRef<HTMLDivElement>(null)
  const dragOrigin = useRef<{ screenX: number; screenY: number } | null>(null)
  const hasDragged = useRef(false)
  const [orbitVisible, setOrbitVisible] = useState(false)
  const [pomodoroActive, setPomodoroActive] = useState(pomodoroService.isActive)
  const [pomodoroTimeDisplay, setPomodoroTimeDisplay] = useState('')

  // Subscribe to pomodoro service for background timer indication
  useEffect(() => {
    const unsub = pomodoroService.subscribe((state) => {
      const active = pomodoroService.isActive
      setPomodoroActive(active)
      if (active) {
        const m = Math.floor(state.remaining / 60)
        const s = state.remaining % 60
        setPomodoroTimeDisplay(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`)
      } else {
        setPomodoroTimeDisplay('')
      }
    })
    return unsub
  }, [])

  // Auto-open pomodoro panel when timer completes
  useEffect(() => {
    return pomodoroService.onComplete(() => {
      useOrbStore.getState().setMode('pomodoro')
    })
  }, [])

  const tiltX = useMotionValue(0)
  const tiltY = useMotionValue(0)
  const springTiltX = useSpring(tiltX, TILT_SPRING)
  const springTiltY = useSpring(tiltY, TILT_SPRING)

  const activeConv = activeConvId ? conversations[activeConvId] : null
  const hasChat = (activeConv?.messages.length ?? 0) > 0
  const isInput = mode === 'input'
  const isConsole = mode === 'console'
  const isPomodoro = mode === 'pomodoro'
  const isTask = mode === 'task'
  const orbSize = isInput || isPomodoro || isTask || (chatExpanded && hasChat) ? 70 : size

  // Determine container layout mode
  const containerMode = isConsole
    ? 'console'
    : isPomodoro
      ? 'pomodoro'
      : isTask
        ? 'task'
        : isInput
          ? 'input'
          : chatExpanded && hasChat
            ? 'chat-open'
            : mode === 'config'
              ? 'config'
              : 'idle'

  // Resize window based on mode & orbit menu
  useLayoutEffect(() => {
    if (isConsole) return

    let w = 300, h = 520

    if (containerMode === 'idle') {
      if (orbitVisible) {
        w = 300
        h = orbSize > 120 ? 440 : 340
      } else {
        w = orbSize; h = orbSize
      }
    } else if (containerMode === 'pomodoro' || containerMode === 'task') {
      h = 380
    } else if (containerMode === 'input') {
      h = 440
    } else if (containerMode === 'chat-open') {
      h = 640
    }

    function doResize() { window.electronAPI?.resize(w, h) }
    doResize()
    // electronAPI may not be ready yet - retry shortly
    const t = setTimeout(doResize, 100)
    return () => clearTimeout(t)
  }, [containerMode, orbSize, isConsole, orbitVisible])

  // ── Event handlers ────────────────────────────────────

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!orbRef.current || dragOrigin.current) return
      const rect = orbRef.current.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const dx = (e.clientX - cx) / (rect.width / 2)
      const dy = (e.clientY - cy) / (rect.height / 2)
      tiltX.set(-dy * 12)
      tiltY.set(dx * 12)
    },
    [tiltX, tiltY],
  )

  const handleMouseEnter = useCallback(() => setHovered(true), [setHovered])
  const handleMouseLeave = useCallback(() => {
    setHovered(false)
    tiltX.set(0)
    tiltY.set(0)
  }, [setHovered, tiltX, tiltY])

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return
      hasDragged.current = false
      dragOrigin.current = { screenX: e.screenX, screenY: e.screenY }

      const handleMove = (ev: PointerEvent) => {
        if (!dragOrigin.current) return
        const dx = ev.screenX - dragOrigin.current.screenX
        const dy = ev.screenY - dragOrigin.current.screenY
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          if (!hasDragged.current) {
            hasDragged.current = true
            setDragging(true)
          }
        }
        dragOrigin.current = { screenX: ev.screenX, screenY: ev.screenY }
        window.electronAPI?.moveWindowBy(dx, dy)
      }
      const handleUp = () => {
        if (hasDragged.current) setDragging(false)
        dragOrigin.current = null
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleUp)
      }
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
    },
    [setDragging],
  )

  /** Expand to input mode — reused by orb click and background click. */
  const expandToInput = useCallback(() => {
    const state = useChatStore.getState()
    const convList = Object.values(state.conversations).sort((a, b) => {
      const aTime = a.messages.length > 0 ? a.messages[a.messages.length - 1].timestamp : a.createdAt
      const bTime = b.messages.length > 0 ? b.messages[b.messages.length - 1].timestamp : b.createdAt
      return bTime - aTime
    })
    if (convList.length === 0) {
      createConversation()
    } else if (!state.activeConvId || !state.conversations[state.activeConvId]) {
      state.switchConversation(convList[0].id)
    }
    setExpanded(true)
    setMode('input')
  }, [setExpanded, setMode, createConversation])

  const handleClick = useCallback(() => {
    if (hasDragged.current) return
    if (isPomodoro) return

    const isChatting = Boolean(chatExpanded || isInput)
    if (isChatting) {
      setOrbitVisible(false)
      setExpanded(false)
      setMode('idle')
    } else {
      expandToInput()
    }
  }, [chatExpanded, isInput, setExpanded, setMode, isPomodoro, expandToInput])

  /** Click on container background → toggle between idle and input. */
  const handleContainerClick = useCallback(
    (e: React.MouseEvent) => {
      // Let interactive children handle themselves
      const target = e.target as HTMLElement
      if (target.closest('button, input, textarea, [role="button"], .aura-orb, .chat-panel, .input-panel, .pomodoro-card')) return

      const currentMode = useOrbStore.getState().mode
      if (currentMode === 'input') {
        setOrbitVisible(false)
        setExpanded(false)
        setMode('idle')
      } else if (currentMode === 'idle') {
        // chat-open: collapse the chat panel
        const chatState = useChatStore.getState()
        if (chatState.isExpanded) {
          setExpanded(false)
        }
        // true idle (no panels): do nothing — only orb click expands
      }
    },
    [expandToInput, setExpanded, setMode],
  )

  // ── Native context menu (separate OS window) ──────────

  // ── Context menu (event-based, menu stays open) ──

  useEffect(() => {
    const unsub1 = window.electronAPI?.onMenuAction?.((id) => {
      if (id === 'config') setMode('config')
      else if (id === 'dialog') useAppModeStore.getState().setMode('dialog')
      else if (id === 'store') { useAppModeStore.getState().setDialogStoreMode(true); useAppModeStore.getState().setMode('dialog') }
      else if (id === 'quit') window.electronAPI?.quit()
      else if (id.startsWith('style_')) {
        setUiStyle(id.replace('style_', '') as UiStyle)
      }
    })
    const unsub2 = window.electronAPI?.onMenuClose?.(() => {})
    return () => { unsub1?.(); unsub2?.() }
  }, [setMode, setUiStyle])

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()

    const currentStyle = useOrbStore.getState().uiStyle
    const chk = (s: string, l: string) => currentStyle === s ? '✓ ' + l : l

    window.electronAPI?.openContextMenu([
      { id: 'config', label: '配置 API' },
      { id: 'dialog', label: '打开对话框' },
      { id: 'store', label: 'Store模式' },
      { type: 'separator' as const, id: '', label: '' },
      { id: 'style_liquid-glass', label: chk('liquid-glass', '液态玻璃') },
      { id: 'style_amber', label: chk('amber', '琥珀 · 熔金') },
      { id: 'style_nebula', label: chk('nebula', '暗夜星云') },
      { id: 'style_ice-crystal', label: chk('ice-crystal', '冰晶') },
      { id: 'style_apple-glass', label: chk('apple-glass', 'Apple Glass') },
      { id: 'style_apple-glass-flow', label: chk('apple-glass-flow', 'Apple Glass · 流光') },
      { type: 'separator' as const, id: '', label: '' },
      { id: 'quit', label: '退出' },
    ])
  }

  // ── Send message → API ────────────────────────────────
  const handleSend = useCallback(async (text: string) => {
    const { addMessage, setLoading, clearThoughts } = useChatStore.getState()

    // Add user message
    addMessage('user', text)

    // Build API messages from current active conversation
    setLoading(true)
    const state = useChatStore.getState()
    const conv = state.activeConvId ? state.conversations[state.activeConvId] : null
    const convMessages = conv?.messages ?? []
    const apiMessages = convMessages.slice(-10).map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }))

    try {
      const res = await sendChatMessage(apiMessages, (thought) => {
        if (thought) useChatStore.getState().addThought(thought)
      })
      if (res.success) {
        useChatStore.getState().addMessage('assistant', res.content)
      } else {
        useChatStore.getState().addMessage('assistant', `[错误] ${res.error}`)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      useChatStore.getState().addMessage('assistant', `[错误] ${msg}`)
    } finally {
      useChatStore.getState().setLoading(false)
      useChatStore.getState().clearThoughts()
      await resizeWindow(640)
    }
  }, [])

  const handleCloseInput = useCallback(() => {
    setExpanded(false)
    setMode('idle')
  }, [setMode, setExpanded])

  const handleClosePomodoro = useCallback(() => {
    setExpanded(false)
    setMode('idle')
  }, [setMode, setExpanded])

  const handleCloseTask = useCallback(() => {
    setMode('idle')
  }, [setMode])

  // ── Render ────────────────────────────────────────────

  const containerClass = `aura-orb-container mode-${containerMode}`

  return (
    <div className={containerClass} onClick={handleContainerClick}>
      {/* Chat history — above orb */}
      {!isConsole && !isPomodoro && !isTask && <ChatBubble />}

      {/* Spacer when chat is open */}
      {containerMode === 'chat-open' && <div className="aura-orb-spacer" />}

      {/* Apple Glass lens filter (inline SVG + canvas) */}
      {!isConsole && !isPomodoro && !isTask && (uiStyle === 'apple-glass' || uiStyle === 'apple-glass-flow') && <AppleLensFilter />}

      {/* Main orb (wrapped so activity dot sits outside 3D clipping context) */}
      {!isConsole && !isPomodoro && !isTask && (
        <div className="aura-orb-wrap" style={{ width: orbSize, height: orbSize }}>
        <motion.div
          ref={orbRef}
          className={`aura-orb style-${uiStyle}`}
          style={{
            width: orbSize,
            height: orbSize,
            rotateX: springTiltX,
            rotateY: springTiltY,
            perspective: 600,
          }}
          animate={{
            scale: isInput ? 1 : animParams.breathScale,
            y: isInput ? 0 : animParams.floatY,
          }}
          transition={{
            scale: {
              duration: isInput ? 0.3 : animParams.breathDuration,
              repeat: isInput ? 0 : Infinity,
              ease: 'easeInOut',
            },
            y: {
              duration: isInput ? 0.3 : animParams.floatDuration,
              repeat: isInput ? 0 : Infinity,
              ease: 'easeInOut',
            },
          }}
          onPointerDown={handlePointerDown}
          onMouseMove={handleMouseMove}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
        >
          <div className="aura-orb-highlight" />
          <div className="aura-orb-glint" />
          <div className="aura-orb-inner-glow" />
          <div className="aura-orb-crescent" />
        </motion.div>

          {/* Activity dot — outside orb to avoid 3D-clipping from framer-motion transforms */}
          <motion.div
            className={`aura-orb-activity ${activity.level}${pomodoroActive && !isPomodoro ? ' pomodoro-bg' : ''}`}
            animate={activity.level === 'active' && !isInput ? { scale: [1, 1.3, 1] } : { scale: 1 }}
            transition={{
              scale: {
                duration: 1.2,
                repeat: activity.level === 'active' && !isInput ? Infinity : 0,
                ease: 'easeInOut',
              },
            }}
          />

          {/* Pomodoro countdown overlay on orb when timer runs in background */}
          {pomodoroActive && !isPomodoro && (
            <div
              className="aura-orb-pomodoro-time"
              style={{ fontSize: Math.max(13, Math.round(orbSize * 0.28)) }}
            >
              {pomodoroTimeDisplay}
            </div>
          )}

          {/* Satellite orbit menu — always mounted, visibility controlled internally */}
          {mode === 'idle' && !chatExpanded && (
            <OrbitMenu orbHovered={isHovered} orbSize={orbSize} isDragging={isDragging} onVisibleChange={setOrbitVisible} />
          )}
        </div>
      )}

      {/* Orbiting ring (after orb so ~ sibling selector works) */}
      {!isConsole && !isPomodoro && !isTask && (
        <motion.div
          className="aura-orb-ring"
          animate={{ scale: isHovered ? 1.18 : 1, opacity: isHovered ? 0.45 : 0.12 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      )}

      {/* Input panel */}
      <AnimatePresence>
        {isInput && <InputPanel onSend={handleSend} onClose={handleCloseInput} />}
      </AnimatePresence>

      {/* Pomodoro timer */}
      <AnimatePresence>
        {isPomodoro && <Pomodoro onClose={handleClosePomodoro} />}
      </AnimatePresence>

      {/* Task list */}
      <AnimatePresence>
        {isTask && <Task onClose={handleCloseTask} />}
      </AnimatePresence>

      {/* Tooltip hint */}
      <AnimatePresence>
        {isHovered && mode === 'idle' && !chatExpanded && (
          <motion.div
            className="aura-orb-hint"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2 }}
          >
            Click to chat · Right-click for menu
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
