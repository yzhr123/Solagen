import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChatStore } from '../../store/chatStore'
import { useOrbStore } from '../../store/orbStore'
import { useAppModeStore } from '../../store/appModeStore'
import { useSkillStore } from '../../store/skillStore'
import { useMemoryStore, type MemoryCategory } from '../../store/memoryStore'
import { useScheduleStore, type RepeatMode } from '../../store/scheduleStore'
import { sendChatMessage } from '../../services/api'
import { loadGeneratedFiles, deleteGeneratedFile, readGeneratedFile } from '../../services/fileStorage'
import { MarkdownBlock } from '../MarkdownBlock/MarkdownBlock'
import { StorePanel } from '../StorePanel/StorePanel'
import { RightPanel } from '../RightPanel/RightPanel'
import { useAICancel } from '../../hooks/useAICancel'
import './DialogLayout.css'

type SidebarTab = 'conversations' | 'skills' | 'memories' | 'schedules' | 'files'

export function DialogLayout() {
  const {
    conversations,
    folders,
    activeConvId,
    isLoading,
    thought,
    thoughts,
    createConversation,
    deleteConversation,
    switchConversation,
    addMessage,
    setLoading,
  } = useChatStore()
  const setMode = useAppModeStore((s) => s.setMode)
  const skillStore = useSkillStore()
  const memoryStore = useMemoryStore()
  const { schedules, addSchedule, deleteSchedule, toggleEnabled: toggleSchedEnabled } = useScheduleStore()

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('conversations')
  const [storeMode, setStoreMode] = useState(false)
  const [rightPanelOpen, setRightPanelOpen] = useState(false)
  const [input, setInput] = useState('')

  useEffect(() => {
    if (useAppModeStore.getState().dialogStoreMode) {
      setStoreMode(true)
      useAppModeStore.getState().setDialogStoreMode(false)
    }
  }, [])
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const activeConv = activeConvId ? conversations[activeConvId] : null
  const convList = Object.values(conversations).sort((a, b) => b.createdAt - a.createdAt)
  const { showCancelHint } = useAICancel(isLoading)

  // Generated files state
  const [files, setFiles] = useState<GeneratedFileEntry[]>([])
  useEffect(() => {
    loadGeneratedFiles().then(setFiles).catch(() => {})
  }, [sidebarTab])

  // Slash command detection: /skill
  const showSkillList = useMemo(() => {
    const t = input.trim()
    return t === '/' || t === '/skill' || t === '/skills'
  }, [input])

  const rehydrateSkills = useSkillStore((s) => s.hydrate)
  useEffect(() => {
    if (showSkillList) rehydrateSkills()
  }, [showSkillList, rehydrateSkills])

  // ── Skills CRUD state ──
  const [skEditId, setSkEditId] = useState<string | null>(null)
  const [skEditName, setSkEditName] = useState('')
  const [skEditDesc, setSkEditDesc] = useState('')
  const [skEditContent, setSkEditContent] = useState('')
  const [skAddOpen, setSkAddOpen] = useState(false)
  const [skAddName, setSkAddName] = useState('')
  const [skAddDesc, setSkAddDesc] = useState('')
  const [skAddContent, setSkAddContent] = useState('')

  // ── Memories CRUD state ──
  const [memEditId, setMemEditId] = useState<string | null>(null)
  const [memEditText, setMemEditText] = useState('')
  const [memEditCat, setMemEditCat] = useState<MemoryCategory>('fact')
  const [memAddOpen, setMemAddOpen] = useState(false)
  const [memAddText, setMemAddText] = useState('')
  const [memAddCat, setMemAddCat] = useState<MemoryCategory>('fact')

  // ── Schedules CRUD state ──
  const [schedAddOpen, setSchedAddOpen] = useState(false)
  const [schedTitle, setSchedTitle] = useState('')
  const [schedMsg, setSchedMsg] = useState('')
  const [schedDate, setSchedDate] = useState('')
  const [schedTime, setSchedTime] = useState('')
  const [schedRepeat, setSchedRepeat] = useState<RepeatMode>('none')

  // ── Files state ──
  const [filePreview, setFilePreview] = useState<{ fileName: string; content: string } | null>(null)
  const [confirmDelFile, setConfirmDelFile] = useState<string | null>(null)
  const confirmDelFileTimer = useRef<ReturnType<typeof setTimeout>>()
  const [browsePath, setBrowsePath] = useState('')
  const [browseBase, setBrowseBase] = useState('')

  const handleBrowse = useCallback(async () => {
    try {
      const result = await window.electronAPI?.browseDir(browsePath.trim() || undefined)
      if (result) {
        setFiles(result.files)
        setBrowseBase(result.baseDir)
      }
    } catch { /* ignore */ }
  }, [browsePath])

  // ── Two-click conversation delete ──
  const [confirmDelConv, setConfirmDelConv] = useState<string | null>(null)
  const confirmDelConvTimer = useRef<ReturnType<typeof setTimeout>>()
  const [editingConvId, setEditingConvId] = useState<string | null>(null)
  const [editConvTitle, setEditConvTitle] = useState('')
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null)
  const [editFolderName, setEditFolderName] = useState('')
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set())
  const [expandedFileDirs, setExpandedFileDirs] = useState<Set<string>>(new Set())
  const [moveConvId, setMoveConvId] = useState<string | null>(null)
  const [moveMenuPos, setMoveMenuPos] = useState<{ x: number; y: number } | null>(null)
  const [folderMenu, setFolderMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Click outside → close menus
  useEffect(() => {
    if (!moveConvId && !folderMenu) return
    const close = () => { setMoveConvId(null); setMoveMenuPos(null); setFolderMenu(null) }
    const t = setTimeout(() => document.addEventListener('click', close), 0)
    return () => { clearTimeout(t); document.removeEventListener('click', close) }
  }, [moveConvId, folderMenu])

  // Keep menu inside viewport
  useEffect(() => {
    if (!menuRef.current) return
    const el = menuRef.current
    const rect = el.getBoundingClientRect()
    const maxX = window.innerWidth - rect.width - 4
    const maxY = window.innerHeight - rect.height - 4
    if (rect.left > maxX) el.style.left = maxX + 'px'
    if (rect.top > maxY) el.style.top = maxY + 'px'
    if (rect.left < 4) el.style.left = '4px'
    if (rect.top < 4) el.style.top = '4px'
  })

  // ── Skills keyboard navigation ──
  const [skFocusedIdx, setSkFocusedIdx] = useState(-1)
  const skListRef = useRef<HTMLDivElement>(null)

  // ── Slash command popup keyboard navigation ──
  const [slashFocusedIdx, setSlashFocusedIdx] = useState(-1)
  const slashListRef = useRef<HTMLDivElement>(null)

  // ── Voice input (open browser page) ──
  const [isRecording, setIsRecording] = useState(false)

  // Listen for text returned from speech page & auto-send
  useEffect(() => {
    if (!window.electronAPI?.onSpeechInput) return
    const cleanup = window.electronAPI.onSpeechInput((text) => {
      setInput(text)
      // Auto-send on next tick
      setTimeout(async () => {
        const trimmed = text.trim()
        if (!trimmed || isLoading) return
        setInput('')
        addMessage('user', trimmed)
        setLoading(true)
        const conv = useChatStore.getState().activeConvId
          ? useChatStore.getState().conversations[useChatStore.getState().activeConvId!]
          : null
        const messages = conv?.messages ?? []
        const apiMessages = messages.slice(-10).map((m) => ({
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
        }
      }, 50)
    })
    return cleanup
  }, [])

  const toggleVoice = useCallback(() => {
    if (isRecording) {
      setIsRecording(false)
      return
    }
    window.electronAPI?.openSpeechPage()
    setIsRecording(true)
    setTimeout(() => setIsRecording(false), 2000)
  }, [isRecording])

  // Auto-create a conversation when entering dialog mode with none
  useEffect(() => {
    if (!activeConvId && convList.length > 0) {
      switchConversation(convList[0].id)
    } else if (!activeConvId) {
      createConversation()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConv?.messages.length])

  const handleSend = useCallback(async () => {
    const text = input.trim()
    if (!text || isLoading) return
    setInput('')

    addMessage('user', text)

    const conv = useChatStore.getState().activeConvId
      ? useChatStore.getState().conversations[useChatStore.getState().activeConvId!]
      : null
    const messages = conv?.messages ?? []
    const apiMessages = messages.slice(-10).map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }))

    setLoading(true)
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
    }
  }, [input, isLoading, addMessage, setLoading])

  const handleSwitchOrb = useCallback(() => {
    useOrbStore.getState().setMode('idle')
    useChatStore.getState().setExpanded(false)
    setMode('orb')
  }, [setMode])

  const handlePickSkill = useCallback((name: string) => {
    setInput(`/skill ${name} `)
  }, [])

  const handleNewChat = useCallback(() => {
    createConversation()
  }, [createConversation])

  const skills = Object.values(skillStore.skills).sort((a, b) => b.createdAt - a.createdAt)
  const focusableSkills = useMemo(() => skills.filter((sk) => skEditId !== sk.id), [skills, skEditId])

  const handleDeleteConv = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.stopPropagation()
      if (confirmDelConv !== id) {
        setConfirmDelConv(id)
        clearTimeout(confirmDelConvTimer.current)
        confirmDelConvTimer.current = setTimeout(() => setConfirmDelConv(null), 3000)
      } else {
        clearTimeout(confirmDelConvTimer.current)
        setConfirmDelConv(null)
        deleteConversation(id)
      }
    },
    [confirmDelConv, deleteConversation],
  )

  // Reset skill keyboard focus when switching tabs or skills change
  useEffect(() => {
    setSkFocusedIdx(-1)
  }, [sidebarTab, focusableSkills.length])

  // Scroll focused skill into view
  useEffect(() => {
    if (skFocusedIdx < 0 || !skListRef.current) return
    const items = skListRef.current.querySelectorAll('.dialog-sk-item')
    const el = items[skFocusedIdx] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [skFocusedIdx])

  // Reset slash popup focus when list appears/disappears
  useEffect(() => {
    setSlashFocusedIdx(-1)
  }, [showSkillList, skills.length])

  // Scroll focused slash item into view
  useEffect(() => {
    if (slashFocusedIdx < 0 || !slashListRef.current) return
    const items = slashListRef.current.querySelectorAll('.dialog-sk-slash-item')
    const el = items[slashFocusedIdx] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [slashFocusedIdx])

  const handleSkillKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (focusableSkills.length === 0) return
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSkFocusedIdx((i) => (i >= focusableSkills.length - 1 ? 0 : i + 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSkFocusedIdx((i) => (i <= 0 ? focusableSkills.length - 1 : i - 1))
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        if (skFocusedIdx >= 0 && skFocusedIdx < focusableSkills.length) {
          skillStore.toggleEnabled(focusableSkills[skFocusedIdx].id)
        }
      }
    },
    [focusableSkills, skFocusedIdx, skillStore],
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (showSkillList && skills.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSlashFocusedIdx((i) => (i >= skills.length - 1 ? 0 : i + 1))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSlashFocusedIdx((i) => (i <= 0 ? skills.length - 1 : i - 1))
          return
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          if (slashFocusedIdx >= 0 && slashFocusedIdx < skills.length) {
            handlePickSkill(skills[slashFocusedIdx].name)
          }
          return
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleSend()
      }
    },
    [handleSend, showSkillList, skills, slashFocusedIdx, handlePickSkill],
  )

  const memories = Object.values(memoryStore.memories).sort((a, b) => b.createdAt - a.createdAt)
  const schedList = Object.values(schedules).sort((a, b) => a.triggerAt - b.triggerAt)

  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  const fmtSchedRepeat = (r: RepeatMode) => {
    switch (r) {
      case 'hourly': return '每小时'
      case 'daily': return '每天'
      case 'weekly': return '每周'
      default: return '单次'
    }
  }

  const fmtFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes}B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`
    return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  }

  const renderSidebarContent = () => {
    switch (sidebarTab) {
      case 'conversations': {
        const folderList = Object.values(folders || {}).sort((a: any, b: any) => a.createdAt - b.createdAt)
        const rootConvs = convList.filter((c) => !c.folderId)
        const inMoveId = moveConvId
        return (
          <>
            <div className="dialog-conv-header">
              <button className="dialog-new-btn" onClick={handleNewChat} style={{flex:1}}>
                <svg viewBox="0 0 16 16" fill="none" width="12" height="12">
                  <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span>新对话</span>
              </button>
              <button className="dialog-new-btn" onClick={() => setShowNewFolder(!showNewFolder)} title="新建文件夹">
                <svg viewBox="0 0 16 16" fill="none" width="12" height="12">
                  <path d="M2 4h5l2 2h5v7H2V4z" stroke="currentColor" strokeWidth="1.2" fill="none"/>
                </svg>
                <span>新建文件夹</span>
              </button>
            </div>
            {showNewFolder && (
              <div className="dialog-folder-form">
                <input className="dialog-folder-input" placeholder="文件夹名称" value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && newFolderName.trim()) { useChatStore.getState().createFolder(newFolderName.trim()); setNewFolderName(''); setShowNewFolder(false) }}} autoFocus />
              </div>
            )}
            <div className="dialog-conv-scroll dialog-conv-scroll-root">
              {rootConvs.map((conv) => (
                <div key={conv.id} className={`dialog-conv-item ${conv.id === activeConvId ? 'active' : ''}`} onClick={() => switchConversation(conv.id)}
                  onContextMenu={(e) => { e.preventDefault(); setMoveConvId(conv.id); setMoveMenuPos({ x: e.clientX, y: e.clientY }) }}>
                  {editingConvId === conv.id ? (
                    <input className="dialog-conv-rename-input" value={editConvTitle}
                      onChange={(e) => setEditConvTitle(e.target.value)}
                      onBlur={() => { if (editConvTitle.trim()) useChatStore.getState().setConversationTitle(conv.id, editConvTitle.trim()); setEditingConvId(null) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { if (editConvTitle.trim()) useChatStore.getState().setConversationTitle(conv.id, editConvTitle.trim()); setEditingConvId(null); e.stopPropagation() } if (e.key === 'Escape') { setEditingConvId(null); e.stopPropagation() } }}
                      autoFocus onClick={(e) => e.stopPropagation()} />
                  ) : (
                    <span className="dialog-conv-title" onDoubleClick={(e) => { e.stopPropagation(); setEditingConvId(conv.id); setEditConvTitle(conv.title) }}>{conv.title}</span>
                  )}
                  <button className={`dialog-conv-del ${confirmDelConv === conv.id ? 'confirming' : ''}`}
                    onClick={(e) => handleDeleteConv(e, conv.id)}
                    title={confirmDelConv === conv.id ? '确认删除' : '删除'}
                  >{confirmDelConv === conv.id ? '确认?' : '✕'}</button>
                </div>
              ))}
            </div>
            {moveConvId && moveMenuPos && (
              <div className="dialog-folder-menu" ref={menuRef} style={{ position: 'fixed', left: moveMenuPos.x, top: moveMenuPos.y, zIndex: 100 }}>
                {folderList.length === 0 ? (
                  <span className="dialog-folder-menu-item" style={{ color: 'rgba(255,255,255,0.3)' }}>暂无文件夹</span>
                ) : (
                  folderList.map((f: any) => (
                    <button key={f.id} className="dialog-folder-menu-item" onClick={() => { const conv = convList.find(c => c.id === moveConvId); if (conv) useChatStore.getState().setConversationFolder(moveConvId, conv.folderId === f.id ? undefined : f.id); setMoveConvId(null); setMoveMenuPos(null) }}>
                      {convList.find(c => c.id === moveConvId)?.folderId === f.id ? '移出文件夹' : `移至 ${f.name}`}
                    </button>
                  ))
                )}
              </div>
            )}
            {folderList.length > 0 && rootConvs.length > 0 && <div className="dialog-conv-separator" />}
            {folderList.length > 0 && (
              <div className="dialog-conv-scroll dialog-conv-scroll-folders">
                {folderList.map((folder: any) => {
                  const folderConvs = convList.filter((c) => c.folderId === folder.id)
                  const isExpanded = expandedFolders.has(folder.id)
                  return (
                    <div key={folder.id} className="dialog-folder-section">
                      <div className="dialog-folder-header" onClick={() => {
                        const next = new Set(expandedFolders); isExpanded ? next.delete(folder.id) : next.add(folder.id); setExpandedFolders(next)
                      }} onContextMenu={(e) => { e.preventDefault(); setFolderMenu({ id: folder.id, x: e.clientX, y: e.clientY }) }}>
                        <span className="dialog-folder-arrow">{isExpanded ? '▼' : '▶'}</span>
                        {editingFolderId === folder.id ? (
                          <input className="dialog-folder-rename-input" value={editFolderName}
                            onChange={(e) => setEditFolderName(e.target.value)}
                            onBlur={() => { if (editFolderName.trim()) useChatStore.getState().renameFolder(folder.id, editFolderName.trim()); setEditingFolderId(null) }}
                            onKeyDown={(e) => { if (e.key === 'Enter') { if (editFolderName.trim()) useChatStore.getState().renameFolder(folder.id, editFolderName.trim()); setEditingFolderId(null) } if (e.key === 'Escape') setEditingFolderId(null); e.stopPropagation() }}
                            autoFocus onClick={(e) => e.stopPropagation()} />
                        ) : (
                          <span className="dialog-folder-name">{folder.name}</span>
                        )}
                        <span className="dialog-folder-count">{folderConvs.length}</span>
                      </div>
                      {isExpanded && folderConvs.map((conv) => (
                        <div key={conv.id} className={`dialog-conv-item ${conv.id === activeConvId ? 'active' : ''}`} onClick={() => switchConversation(conv.id)}
                          onContextMenu={(e) => { e.preventDefault(); setMoveConvId(conv.id); setMoveMenuPos({ x: e.clientX, y: e.clientY }) }}>
                          {editingConvId === conv.id ? (
                            <input className="dialog-conv-rename-input" value={editConvTitle}
                              onChange={(e) => setEditConvTitle(e.target.value)}
                              onBlur={() => { if (editConvTitle.trim()) useChatStore.getState().setConversationTitle(conv.id, editConvTitle.trim()); setEditingConvId(null) }}
                              onKeyDown={(e) => { if (e.key === 'Enter') { if (editConvTitle.trim()) useChatStore.getState().setConversationTitle(conv.id, editConvTitle.trim()); setEditingConvId(null); e.stopPropagation() } if (e.key === 'Escape') { setEditingConvId(null); e.stopPropagation() } }}
                              autoFocus onClick={(e) => e.stopPropagation()} />
                          ) : (
                            <span className="dialog-conv-title" onDoubleClick={(e) => { e.stopPropagation(); setEditingConvId(conv.id); setEditConvTitle(conv.title) }}>{conv.title}</span>
                          )}
                          <button className={`dialog-conv-del ${confirmDelConv === conv.id ? 'confirming' : ''}`}
                            onClick={(e) => handleDeleteConv(e, conv.id)}
                            title={confirmDelConv === conv.id ? '确认删除' : '删除'}
                          >{confirmDelConv === conv.id ? '确认?' : '✕'}</button>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
            {folderMenu && (
                <div className="dialog-folder-menu" ref={menuRef} style={{ position: 'fixed', left: folderMenu.x, top: folderMenu.y, zIndex: 100 }}>
                  <button className="dialog-folder-menu-item" onClick={() => { const f = folders[folderMenu.id]; if (f) { setEditingFolderId(f.id); setEditFolderName(f.name) }; setFolderMenu(null) }}>重命名</button>
                  <button className="dialog-folder-menu-item dialog-folder-menu-item-danger" onClick={() => { useChatStore.getState().deleteFolder(folderMenu.id); setFolderMenu(null) }}>删除文件夹</button>
                </div>
            )}
          </>
        )
      }

      // ── Skills tab ──────────────────────────────────────
      case 'skills':
        return (
          <div
            className="dialog-sk-container"
            ref={skListRef}
            tabIndex={0}
            onKeyDown={handleSkillKeyDown}
            onFocus={() => { if (skFocusedIdx < 0 && focusableSkills.length > 0) setSkFocusedIdx(0) }}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSkFocusedIdx(-1) }}
          >
            <div className="dialog-sk-header">
              <span>{skills.length} 个技能</span>
              <div className="dialog-sk-header-actions">
                <button className="dialog-sk-btn" onClick={() => skillStore.hydrate()} title="重新加载">
                  ↻
                </button>
                <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => setSkAddOpen(true)}>
                  ✚
                </button>
              </div>
            </div>

            {/* Add skill form */}
            {skAddOpen && (
              <div className="dialog-sk-form">
                <input className="dialog-sk-input" placeholder="技能名称" value={skAddName} onChange={(e) => setSkAddName(e.target.value)} />
                <input className="dialog-sk-input" placeholder="简短描述" value={skAddDesc} onChange={(e) => setSkAddDesc(e.target.value)} />
                <textarea className="dialog-sk-input dialog-sk-textarea" placeholder="技能指令" value={skAddContent} onChange={(e) => setSkAddContent(e.target.value)} rows={3} />
                <div className="dialog-sk-form-actions">
                  <button className="dialog-sk-btn" onClick={() => { setSkAddOpen(false); setSkAddName(''); setSkAddDesc(''); setSkAddContent('') }}>取消</button>
                  <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => {
                    if (!skAddName.trim() || !skAddContent.trim()) return
                    skillStore.addSkill(skAddName.trim(), skAddDesc.trim(), skAddContent.trim())
                    setSkAddOpen(false); setSkAddName(''); setSkAddDesc(''); setSkAddContent('')
                  }}>添加</button>
                </div>
              </div>
            )}

            {/* Skill list */}
            {skills.length === 0 ? (
              <div className="dialog-sk-empty">暂无技能</div>
            ) : (
              skills.map((sk) => (
                skEditId === sk.id ? (
                  <div key={sk.id} className="dialog-sk-form">
                    <input className="dialog-sk-input" value={skEditName} onChange={(e) => setSkEditName(e.target.value)} placeholder="技能名称" />
                    <input className="dialog-sk-input" value={skEditDesc} onChange={(e) => setSkEditDesc(e.target.value)} placeholder="简短描述" />
                    <textarea className="dialog-sk-input dialog-sk-textarea" value={skEditContent} onChange={(e) => setSkEditContent(e.target.value)} placeholder="技能指令" rows={3} />
                    <div className="dialog-sk-form-actions">
                      <button className="dialog-sk-btn" onClick={() => setSkEditId(null)}>取消</button>
                      <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => {
                        if (!skEditName.trim() || !skEditContent.trim()) return
                        skillStore.updateSkill(sk.id, { name: skEditName.trim(), description: skEditDesc.trim(), content: skEditContent.trim() })
                        setSkEditId(null)
                      }}>保存</button>
                    </div>
                  </div>
                ) : (
                  <div key={sk.id} className={`dialog-sk-item ${!sk.enabled ? 'disabled' : ''} ${focusableSkills.indexOf(sk) === skFocusedIdx ? 'active' : ''}`}>
                    <div className="dialog-sk-item-body" onClick={() => skillStore.toggleEnabled(sk.id)}>
                      <span className={`dialog-sk-dot ${sk.enabled ? 'on' : 'off'}`} />
                      <span className="dialog-sk-name">{sk.name}</span>
                      {sk.description && <span className="dialog-sk-desc">{sk.description}</span>}
                    </div>
                    <div className="dialog-sk-item-actions">
                      <button className="dialog-conv-del" onClick={(e) => { e.stopPropagation(); setSkEditId(sk.id); setSkEditName(sk.name); setSkEditDesc(sk.description); setSkEditContent(sk.content) }} title="编辑">✎</button>
                      <button className="dialog-conv-del" onClick={(e) => { e.stopPropagation(); skillStore.deleteSkill(sk.id) }} title="删除">✕</button>
                    </div>
                  </div>
                )
              ))
            )}
          </div>
        )

      // ── Memories tab ────────────────────────────────────
      case 'memories':
        return (
          <>
            <div className="dialog-sk-header">
              <span>{memories.length} 条记忆</span>
              <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => setMemAddOpen(true)}>
                ✚
              </button>
            </div>

            {/* Add memory form */}
            {memAddOpen && (
              <div className="dialog-sk-form">
                <textarea className="dialog-sk-input dialog-sk-textarea" placeholder='例如 "用户喜欢喝黑咖啡"' value={memAddText} onChange={(e) => setMemAddText(e.target.value)} rows={2} />
                <div className="dialog-sk-form-row">
                  <select className="dialog-sk-select" value={memAddCat} onChange={(e) => setMemAddCat(e.target.value as MemoryCategory)}>
                    <option value="preference">偏好</option>
                    <option value="fact">事实</option>
                    <option value="context">上下文</option>
                    <option value="other">其他</option>
                  </select>
                  <div className="dialog-sk-form-actions">
                    <button className="dialog-sk-btn" onClick={() => { setMemAddOpen(false); setMemAddText(''); setMemAddCat('fact') }}>取消</button>
                    <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => {
                      if (!memAddText.trim()) return
                      memoryStore.addMemory(memAddText.trim(), memAddCat)
                      setMemAddOpen(false); setMemAddText(''); setMemAddCat('fact')
                    }}>添加</button>
                  </div>
                </div>
              </div>
            )}

            {/* Memory list */}
            {memories.length === 0 ? (
              <div className="dialog-sk-empty">暂无记忆</div>
            ) : (
              memories.map((mem) => (
                memEditId === mem.id ? (
                  <div key={mem.id} className="dialog-sk-form">
                    <textarea className="dialog-sk-input dialog-sk-textarea" value={memEditText} onChange={(e) => setMemEditText(e.target.value)} rows={2} />
                    <div className="dialog-sk-form-row">
                      <select className="dialog-sk-select" value={memEditCat} onChange={(e) => setMemEditCat(e.target.value as MemoryCategory)}>
                        <option value="preference">偏好</option>
                        <option value="fact">事实</option>
                        <option value="context">上下文</option>
                        <option value="other">其他</option>
                      </select>
                      <div className="dialog-sk-form-actions">
                        <button className="dialog-sk-btn" onClick={() => setMemEditId(null)}>取消</button>
                        <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => {
                          if (!memEditText.trim()) return
                          memoryStore.updateMemory(mem.id, memEditText.trim(), memEditCat)
                          setMemEditId(null)
                        }}>保存</button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div key={mem.id} className="dialog-mem-item">
                    <div className="dialog-mem-body" onClick={() => { setMemEditId(mem.id); setMemEditText(mem.content); setMemEditCat(mem.category) }}>
                      <span className="dialog-mem-cat">{mem.category === 'preference' ? '偏好' : mem.category === 'fact' ? '事实' : mem.category === 'context' ? '上下文' : '其他'}</span>
                      <span className="dialog-mem-text">{mem.content}</span>
                    </div>
                    <button className="dialog-conv-del" onClick={(e) => { e.stopPropagation(); memoryStore.deleteMemory(mem.id) }} title="删除">✕</button>
                  </div>
                )
              ))
            )}
          </>
        )

      // ── Schedules tab ───────────────────────────────────
      case 'schedules':
        return (
          <>
            <div className="dialog-sk-header">
              <span>{schedList.length} 个任务</span>
              <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => setSchedAddOpen(true)}>
                ✚
              </button>
            </div>

            {/* Add schedule form */}
            {schedAddOpen && (
              <div className="dialog-sk-form">
                <input className="dialog-sk-input" placeholder="任务标题" value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} />
                <input className="dialog-sk-input" placeholder="消息内容（选填）" value={schedMsg} onChange={(e) => setSchedMsg(e.target.value)} />
                <div className="dialog-sk-form-row">
                  <input className="dialog-sk-input dialog-sk-date" type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} />
                  <input className="dialog-sk-input dialog-sk-time" type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} />
                </div>
                <div className="dialog-sk-form-row">
                  <select className="dialog-sk-select" value={schedRepeat} onChange={(e) => setSchedRepeat(e.target.value as RepeatMode)}>
                    <option value="none">单次</option>
                    <option value="hourly">每小时</option>
                    <option value="daily">每天</option>
                    <option value="weekly">每周</option>
                  </select>
                  <div className="dialog-sk-form-actions">
                    <button className="dialog-sk-btn" onClick={() => { setSchedAddOpen(false); setSchedTitle(''); setSchedMsg(''); setSchedDate(''); setSchedTime(''); setSchedRepeat('none') }}>取消</button>
                    <button className="dialog-sk-btn dialog-sk-btn-primary" onClick={() => {
                      if (!schedTitle.trim() || !schedDate || !schedTime) return
                      const triggerAt = new Date(`${schedDate}T${schedTime}`).getTime()
                      if (isNaN(triggerAt)) return
                      addSchedule(schedTitle.trim(), schedMsg.trim() || schedTitle.trim(), triggerAt, schedRepeat)
                      setSchedTitle(''); setSchedMsg(''); setSchedDate(''); setSchedTime(''); setSchedRepeat('none')
                      setSchedAddOpen(false)
                    }}>添加</button>
                  </div>
                </div>
              </div>
            )}

            {/* Schedule list */}
            {schedList.length === 0 ? (
              <div className="dialog-sk-empty">暂无定时任务</div>
            ) : (
              schedList.map((s) => (
                <div key={s.id} className={`dialog-sched-item ${!s.enabled ? 'disabled' : ''}`}>
                  <div className="dialog-sched-info" onClick={() => toggleSchedEnabled(s.id)}>
                    <div className="dialog-sched-title">{s.title}</div>
                    <div className="dialog-sched-meta">
                      {fmtTime(s.triggerAt)} · {fmtSchedRepeat(s.repeat)}
                      {!s.enabled && ' · 已停用'}
                    </div>
                  </div>
                  <button className="dialog-sched-del" onClick={(e) => { e.stopPropagation(); deleteSchedule(s.id) }} title="删除">✕</button>
                </div>
              ))
            )}
          </>
        )

      // ── Files tab ───────────────────────────────────────
      case 'files': {
        /* Preview mode */
        if (filePreview) {
          return (
            <>
              <div className="dialog-sk-header">
                <span>{filePreview.fileName}</span>
                <button className="dialog-sk-btn" onClick={() => setFilePreview(null)}>← 返回</button>
              </div>
              <pre className="dialog-file-preview">{filePreview.content}</pre>
            </>
          )
        }

        // Build file tree from flat list
        interface FsNode { name: string; isDir: boolean; files: GeneratedFileEntry[]; children: FsNode[] }
        const root: FsNode = { name: '', isDir: true, files: [], children: [] }
        for (const f of files) {
          if (f.size === -1) {
            // Empty directory marker — ensure the dir node exists
            const parts = f.fileName.replace(/\\/g, '/').split('/')
            let node = root
            for (const part of parts) {
              let child = node.children.find((c) => c.name === part)
              if (!child) { child = { name: part, isDir: true, files: [], children: [] }; node.children.push(child) }
              node = child
            }
            continue
          }
          const parts = f.fileName.replace(/\\/g, '/').split('/')
          let node = root
          for (let i = 0; i < parts.length - 1; i++) {
            let child = node.children.find((c) => c.name === parts[i])
            if (!child) { child = { name: parts[i], isDir: true, files: [], children: [] }; node.children.push(child) }
            node = child
          }
          node.files.push(f)
        }
        // Sort dirs and files
        const sortNode = (n: FsNode) => { n.children.sort((a, b) => a.name.localeCompare(b.name)); n.files.sort((a, b) => b.createdAt - a.createdAt); n.children.forEach(sortNode) }
        sortNode(root)

        const fileItem = (f: GeneratedFileEntry, depth: number) => (
          <div key={f.fileName} className="dialog-file-item" style={{ paddingLeft: 8 + depth * 16 }}>
            <div className="dialog-file-info" onClick={async () => {
              const result = await readGeneratedFile(f.fileName)
              if (result?.success && result.content != null) setFilePreview({ fileName: f.fileName, content: result.content })
            }}>
              <span className="dialog-file-name">{f.fileName.split('/').pop() || f.fileName}</span>
              <span className="dialog-file-size">{fmtFileSize(f.size)} · {fmtTime(f.createdAt)}</span>
            </div>
            <div className="dialog-sk-item-actions">
              <button className="dialog-conv-del dialog-conv-open" onClick={(e) => { e.stopPropagation(); window.electronAPI?.openGeneratedFile?.(f.fileName) }} title="打开">↗</button>
              <button className="dialog-conv-del" onClick={(e) => {
                e.stopPropagation()
                if (confirmDelFile === f.fileName) { deleteGeneratedFile(f.fileName); setFiles((prev) => prev.filter((x) => x.fileName !== f.fileName)); setConfirmDelFile(null) }
                else { setConfirmDelFile(f.fileName); setTimeout(() => setConfirmDelFile((cur) => cur === f.fileName ? null : cur), 3000) }
              }} title={confirmDelFile === f.fileName ? '确认删除' : '删除'}>{confirmDelFile === f.fileName ? '确认?' : '✕'}</button>
            </div>
          </div>
        )

        const renderDir = (node: FsNode, depth: number, fullPath: string): React.ReactNode => {
          if (depth === 0) {
            return <>{node.children.map((c) => renderDir(c, 1, c.name))}{node.files.map((f) => fileItem(f, 0))}</>
          }
          const isExpanded = expandedFileDirs.has(fullPath)
          return (
            <div key={fullPath} className="dialog-folder-section">
              <div className="dialog-folder-header" style={{ paddingLeft: 4 + depth * 12 }} onClick={() => {
                const next = new Set(expandedFileDirs); isExpanded ? next.delete(fullPath) : next.add(fullPath); setExpandedFileDirs(next)
              }}>
                <span className="dialog-folder-arrow">{isExpanded ? '▼' : '▶'}</span>
                <span className="dialog-folder-name">{node.name}</span>
                <span className="dialog-folder-count">{node.files.length + node.children.length}</span>
              </div>
              {isExpanded && (
                <>
                  {node.children.map((c) => renderDir(c, depth + 1, `${fullPath}/${c.name}`))}
                  {node.files.map((f) => fileItem(f, depth + 1))}
                </>
              )}
            </div>
          )
        }

        return (
          <>
            <div className="dialog-sk-header">
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {browseBase ? `${files.length} 个文件` : `${files.length} 个文件`}
              </span>
              {browseBase && (
                <button className="dialog-sk-btn" onClick={() => window.electronAPI?.openDir(browseBase)} title="在资源管理器中打开">📂</button>
              )}
              <button className="dialog-sk-btn" onClick={async () => {
                const list = await loadGeneratedFiles()
                setFiles(list)
                setBrowseBase('')
              }} title="刷新">↻</button>
            </div>
            <div className="dialog-conv-scroll dialog-conv-scroll-root" style={{ flex: 1 }}>
              {files.length === 0 ? (
                <div className="dialog-sk-empty">暂无文件</div>
              ) : renderDir(root, 0, '')}
            </div>
            <div className="dialog-browse-bar">
              <input className="dialog-browse-input" placeholder="本机路径，如 D:/projects" value={browsePath}
                onChange={(e) => setBrowsePath(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleBrowse() }} />
              <button className="dialog-browse-btn" onClick={handleBrowse}>搜索</button>
            </div>
          </>
        )
      }
    }
  }

  return (
    <div className={`dialog-layout${rightPanelOpen ? ' solid-bg' : ''}`}>
      {/* ── Header ── */}
      <div className="dialog-header">
        <div className="dialog-header-title">
          <svg className="dialog-header-icon" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8" r="2" fill="currentColor" />
          </svg>
          <span>Solagen</span>
        </div>
        <div className="dialog-header-actions">
          {storeMode ? (
            <button className="dialog-btn dialog-btn-action dialog-btn-primary" onClick={() => setStoreMode(false)} title="返回对话框">
              <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
                <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <span>返回</span>
            </button>
          ) : (
            <button className="dialog-btn dialog-btn-action" onClick={() => setStoreMode(true)} title="Store">
              <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
                <rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
                <rect x="9" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
                <rect x="2" y="9" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
                <rect x="9" y="9" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
              </svg>
              <span>Store</span>
            </button>
          )}
          <button
            className={`dialog-btn dialog-btn-action${rightPanelOpen ? ' dialog-btn-primary' : ''}`}
            onClick={() => setRightPanelOpen((v) => !v)}
            title="终端"
          >
            <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
              <path d="M3 5l3 3-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M9 10h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
              <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            <span>终端</span>
          </button>
          <button className="dialog-btn dialog-btn-action" onClick={handleSwitchOrb} title="切换为悬浮球">
            <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
              <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="8" cy="8" r="2" fill="currentColor" />
              <path d="M8 2v2M8 12v2M2 8h2M12 8h2" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            <span>悬浮球</span>
          </button>
          <button className="dialog-btn" onClick={() => window.electronAPI?.hideWindow?.()} title="隐藏（Alt+S）">—</button>
          <button className="dialog-btn dialog-btn-close" onClick={() => window.electronAPI?.quit()} title="退出">
            <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Body ── */}
      {storeMode ? (
        <StorePanel onClose={() => setStoreMode(false)} />
      ) : (
      <div className="dialog-main">
        <div className="dialog-body">
        {/* ── Sidebar ── */}
        <aside className="dialog-sidebar">
          <div className="dialog-sidebar-tabs">
            {(['conversations', 'skills', 'memories', 'schedules', 'files'] as SidebarTab[]).map((tab) => (
              <button
                key={tab}
                className={`dialog-sidebar-tab ${sidebarTab === tab ? 'active' : ''}`}
                onClick={() => setSidebarTab(tab)}
              >
                {tab === 'conversations' ? '对话' :
                 tab === 'skills' ? '技能' :
                 tab === 'memories' ? '记忆' :
                 tab === 'schedules' ? '定时' : '文件'}
              </button>
            ))}
          </div>
          <div className="dialog-sidebar-content">
            {renderSidebarContent()}
          </div>
        </aside>

        {/* ── Chat area ── */}
        <main className="dialog-chat">
          {activeConv && activeConv.messages.length > 0 ? (
            <div className="dialog-msgs">
              {activeConv.messages.map((msg) => (
                <div key={msg.id} className={`dialog-msg dialog-msg-${msg.role}`}>
                  <div className="dialog-msg-avatar">
                    {msg.role === 'user' ? 'U' : 'S'}
                  </div>
                  <div className="dialog-msg-content md-msg">
                    <MarkdownBlock content={msg.content} />
                  </div>
                  <button className="dialog-msg-copy" onClick={() => {
                    navigator.clipboard.writeText(msg.content).catch(() => {
                      const ta = document.createElement('textarea')
                      ta.value = msg.content; ta.style.position = 'fixed'; ta.style.opacity = '0'
                      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta)
                    })
                  }} title="复制">
                    <svg viewBox="0 0 16 16" fill="none" width="11" height="11">
                      <rect x="4" y="2" width="10" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
                      <path d="M2 5v8a1 1 0 001 1h8" stroke="currentColor" strokeWidth="1.2" />
                    </svg>
                  </button>
                </div>
              ))}
              {isLoading && (
                <div className="dialog-msg dialog-msg-assistant">
                  <div className="dialog-msg-avatar">S</div>
                  <div className="dialog-msg-content dialog-msg-thinking">
                    {showCancelHint ? (
                      <span className="dialog-cancel-hint">再按 Esc 暂停</span>
                    ) : thoughts.length > 0 ? (
                      <div className="dialog-thoughts">
                        {thoughts.map((t, i) => (
                          <div key={i} className="dialog-thought-line">{t}</div>
                        ))}
                      </div>
                    ) : (
                      '思考中……'
                    )}
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          ) : (
            <div className="dialog-empty">
              <div className="dialog-empty-icon">
                <svg viewBox="0 0 24 24" fill="none" width="44" height="44">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5" opacity="0.4" />
                  <path d="M12 8v8M8 12h8" stroke="currentColor" strokeWidth="1.5" opacity="0.4" />
                </svg>
              </div>
              <p className="dialog-empty-text">开始一段新对话</p>
            </div>
          )}

          {/* ── Input ── */}
          <div className="dialog-input-area">
            {/* Slash command popup: /skill */}
            {showSkillList && skills.length > 0 && (
              <div className="dialog-sk-slash" ref={slashListRef}>
                <div className="dialog-sk-slash-header">技能列表</div>
                {skills.map((sk, i) => (
                  <div
                    key={sk.id}
                    className={`dialog-sk-slash-item ${i === slashFocusedIdx ? 'active' : ''}`}
                    onClick={() => handlePickSkill(sk.name)}
                    onMouseEnter={() => setSlashFocusedIdx(i)}
                  >
                    <span className={`dialog-sk-slash-dot ${sk.enabled ? 'on' : 'off'}`} />
                    <span className="dialog-sk-slash-name">{sk.name}</span>
                    {sk.description && (
                      <span className="dialog-sk-slash-desc">{sk.description}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <textarea
              className="dialog-input"
              placeholder={showSkillList ? '点击技能名称插入…' : '输入消息…'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
            />
            <div className="dialog-btn-col">
              <button
                className={`dialog-mic-btn ${isRecording ? 'recording' : ''}`}
                onClick={toggleVoice}
                title={isRecording ? '停止录音' : '语音输入'}
              >
                <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
                  <rect x="6" y="1" width="4" height="8" rx="2" fill="currentColor" />
                  <path d="M4 7a4 4 0 008 0" stroke="currentColor" strokeWidth="1.2" fill="none" />
                  <line x1="8" y1="11" x2="8" y2="14" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </button>
              <button
                className="dialog-send-btn"
                onClick={handleSend}
                disabled={!input.trim() || isLoading}
              >
                <svg viewBox="0 0 16 16" fill="none" width="16" height="16">
                  <path d="M2 8l12-6-6 12-2-4-4-2z" fill="currentColor" />
                </svg>
              </button>
            </div>
          </div>
        </main>
      </div>
      {rightPanelOpen && <RightPanel />}
      </div>
      )}    
    </div>
  )
}
