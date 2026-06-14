import { useCallback, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { useChatStore } from '../../store/chatStore'
import { useOrbStore } from '../../store/orbStore'
import { MarkdownBlock } from '../MarkdownBlock/MarkdownBlock'
import { useAICancel } from '../../hooks/useAICancel'
import './ChatBubble.css'

/** Tracks which conversations have already triggered auto-expand. Module-level = survives remounts. */
const autoExpandedConvs = new Set<string>()

export function ChatBubble() {
  const {
    conversations,
    activeConvId,
    isExpanded,
    isLoading,
    thought,
    thoughts,
    switchConversation,
    toggleExpanded,
    setExpanded,
    createConversation,
    deleteConversation,
  } = useChatStore()
  const { showCancelHint, primeCancel } = useAICancel(isLoading)
  const mode = useOrbStore((s) => s.mode)
  const setMode = useOrbStore((s) => s.setMode)

  const listRef = useRef<HTMLDivElement>(null)
  const convList = Object.values(conversations).sort((a, b) => {
    const aTime = a.messages.length > 0 ? a.messages[a.messages.length - 1].timestamp : a.createdAt
    const bTime = b.messages.length > 0 ? b.messages[b.messages.length - 1].timestamp : b.createdAt
    return bTime - aTime
  })
  const activeConv = activeConvId ? conversations[activeConvId] : null
  const messages = activeConv?.messages ?? []

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (!listRef.current || !isExpanded) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages.length, isExpanded])

  // Auto-expand ONLY on first message per conversation, never steal collapse.
  // Uses module-level Set so it survives component remounts (dialog↔orb switching).
  useEffect(() => {
    if (messages.length > 0 && activeConvId && !autoExpandedConvs.has(activeConvId)) {
      autoExpandedConvs.add(activeConvId)
      setExpanded(true)
    }
  }, [messages.length, activeConvId, setExpanded])

  const handleNew = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      createConversation()
    },
    [createConversation],
  )

  const handleDelete = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.stopPropagation()
      deleteConversation(id)
    },
    [deleteConversation],
  )

  const handleOpenConsole = useCallback(() => {
    setMode('console')
  }, [setMode])

  const handleCloseChat = useCallback(() => {
    setExpanded(false)
    setMode('idle')
  }, [setExpanded, setMode])

  // Nothing to show if no conversations and not loading
  if (convList.length === 0 && !isLoading) return null

  if (!isExpanded) {
    if (mode === 'idle') return null
    return (
      <motion.div
        className="chat-container"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <div className="chat-chip" onClick={toggleExpanded}>
          <span className="chat-chip-dot" />
          <span>
            {convList.length > 1
              ? `${convList.length} 个对话`
              : `${activeConv?.messages.length ?? 0} 条消息`}
          </span>
        </div>
      </motion.div>
    )
  }

  // ── Expanded panel ────────────────────────────────────
  return (
    <motion.div
      className="chat-container"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      <div className="chat-panel">
        {/* Header */}
        <div className="chat-header">
          <div className="chat-header-left">
            {activeConv && (
              <span className="chat-header-title" title={activeConv.title}>
                {activeConv.title}
              </span>
            )}
          </div>
          <div className="chat-header-right">
            <button className="chat-header-btn" onClick={handleNew} title="新对话">
              ✚
            </button>
            {activeConv && convList.length > 0 && (
              <button
                className="chat-header-btn"
                onClick={(e) => handleDelete(e, activeConvId!)}
                title="删除当前对话"
              >
                🗑
              </button>
            )}
            <button className="chat-header-btn" onClick={handleOpenConsole} title="管理对话">
              ☰
            </button>
            <button className="chat-header-btn" onClick={handleCloseChat} title="收起">
              ▾
            </button>
          </div>
        </div>

        {/* Conversation tabs (shown when 2+ conversations) */}
        {convList.length >= 2 && (
          <div className="chat-conv-switcher">
            {convList.map((conv) => (
              <div
                key={conv.id}
                className={`chat-conv-tab ${conv.id === activeConvId ? 'active' : ''}`}
                onClick={() => switchConversation(conv.id)}
              >
                {conv.title}
              </div>
            ))}
          </div>
        )}

        {/* Messages */}
        <div className="chat-messages" ref={listRef}>
          {messages.map((msg) => (
            <div key={msg.id} className={`chat-msg ${msg.role}`}>
              <div className="md-msg">
                <MarkdownBlock content={msg.content} />
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="chat-loading">
              {showCancelHint ? (
                <div className="chat-cancel-hint">再按 Esc 暂停</div>
              ) : (
                <>
                  <div className="chat-loading-dots">
                    <span className="chat-loading-dot" />
                    <span className="chat-loading-dot" />
                    <span className="chat-loading-dot" />
                  </div>
                  {thoughts.length > 0 && (
                    <div className="chat-thoughts">
                      {thoughts.map((t, i) => (
                        <div key={i} className="chat-thought-line">{t}</div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}
