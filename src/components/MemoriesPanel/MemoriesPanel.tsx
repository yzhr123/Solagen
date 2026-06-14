import { useState, useCallback } from 'react'
import { useMemoryStore, type MemoryCategory } from '../../store/memoryStore'
import './MemoriesPanel.css'

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: '偏好',
  fact: '事实',
  context: '上下文',
  other: '其他',
}

const CATEGORY_ORDER: MemoryCategory[] = ['preference', 'fact', 'context', 'other']

export function MemoriesPanel() {
  const { memories, addMemory, updateMemory, deleteMemory } = useMemoryStore()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editCat, setEditCat] = useState<MemoryCategory>('fact')
  const [showAdd, setShowAdd] = useState(false)
  const [addText, setAddText] = useState('')
  const [addCat, setAddCat] = useState<MemoryCategory>('fact')

  const memList = Object.values(memories)
  memList.sort((a, b) => b.createdAt - a.createdAt)

  const handleStartEdit = useCallback((mem: typeof memList[number]) => {
    setEditingId(mem.id)
    setEditText(mem.content)
    setEditCat(mem.category)
  }, [])

  const handleSaveEdit = useCallback(() => {
    if (!editingId || !editText.trim()) return
    updateMemory(editingId, editText.trim(), editCat)
    setEditingId(null)
    setEditText('')
  }, [editingId, editText, editCat, updateMemory])

  const handleCancelEdit = useCallback(() => {
    setEditingId(null)
    setEditText('')
  }, [])

  const handleAdd = useCallback(() => {
    if (!addText.trim()) return
    addMemory(addText.trim(), addCat)
    setAddText('')
    setAddCat('fact')
    setShowAdd(false)
  }, [addText, addCat, addMemory])

  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleString('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })

  return (
    <div className="console-list">
      <div className="console-list-header">
        <span>{memList.length} 条记忆</span>
        <button className="console-btn primary" onClick={() => setShowAdd(true)}>
          ✚ 新增
        </button>
      </div>

      {/* ── Add form ── */}
      {showAdd && (
        <div className="mem-add-form">
          <textarea
            className="mem-input mem-textarea"
            placeholder='例如 "用户喜欢喝黑咖啡"'
            value={addText}
            onChange={(e) => setAddText(e.target.value)}
          />
          <div className="mem-form-row">
            <select
              className="mem-input mem-select"
              value={addCat}
              onChange={(e) => setAddCat(e.target.value as MemoryCategory)}
            >
              {CATEGORY_ORDER.map((c) => (
                <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
              ))}
            </select>
            <div className="mem-form-actions">
              <button className="console-btn" onClick={() => setShowAdd(false)}>
                取消
              </button>
              <button className="console-btn primary" onClick={handleAdd}>
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Empty state ── */}
      {memList.length === 0 && !showAdd && (
        <div className="console-empty">
          <div className="console-empty-icon">🧠</div>
          <div>还没有记忆</div>
          <div className="mem-empty-hint">
            你可以直接告诉 AI 关于你的事情，它会自动保存记忆。
            <br />
            也可以在控制台手动添加。
          </div>
        </div>
      )}

      {/* ── Memory list ── */}
      {memList.map((mem) => (
        <div key={mem.id} className="mem-item">
          {editingId === mem.id ? (
            <div className="mem-edit-area">
              <textarea
                className="mem-input mem-textarea"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                autoFocus
              />
              <div className="mem-form-row">
                <select
                  className="mem-input mem-select"
                  value={editCat}
                  onChange={(e) => setEditCat(e.target.value as MemoryCategory)}
                >
                  {CATEGORY_ORDER.map((c) => (
                    <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                  ))}
                </select>
                <div className="mem-form-actions">
                  <button className="console-btn" onClick={handleCancelEdit}>
                    取消
                  </button>
                  <button className="console-btn primary" onClick={handleSaveEdit}>
                    保存
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="mem-body" onClick={() => handleStartEdit(mem)}>
                <div className="mem-text">{mem.content}</div>
                <div className="mem-meta">
                  <span className={`mem-cat-tag mem-cat-${mem.category}`}>
                    {CATEGORY_LABELS[mem.category]}
                  </span>
                  {' · '}
                  {fmtTime(mem.createdAt)}
                  {mem.updatedAt !== mem.createdAt && ' · 已编辑'}
                </div>
              </div>
              <button
                className="console-conv-del"
                onClick={() => deleteMemory(mem.id)}
                title="删除"
              >
                ✕
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
