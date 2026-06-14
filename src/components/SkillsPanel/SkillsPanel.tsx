import { useState, useCallback, useEffect } from 'react'
import { useSkillStore } from '../../store/skillStore'
import './SkillsPanel.css'

export function SkillsPanel() {
  const { skills, addSkill, updateSkill, deleteSkill, toggleEnabled, hydrate } = useSkillStore()

  // Auto-rehydrate every time the panel mounts
  useEffect(() => { hydrate() }, [hydrate])
  const [reloading, setReloading] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editContent, setEditContent] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [addName, setAddName] = useState('')
  const [addDesc, setAddDesc] = useState('')
  const [addContent, setAddContent] = useState('')

  const skillList = Object.values(skills)
  skillList.sort((a, b) => b.createdAt - a.createdAt)

  const handleStartEdit = useCallback((sk: typeof skillList[number]) => {
    setEditingId(sk.id)
    setEditName(sk.name)
    setEditDesc(sk.description)
    setEditContent(sk.content)
  }, [])

  const handleSaveEdit = useCallback(() => {
    if (!editingId || !editName.trim() || !editContent.trim()) return
    updateSkill(editingId, {
      name: editName.trim(),
      description: editDesc.trim(),
      content: editContent.trim(),
    })
    setEditingId(null)
  }, [editingId, editName, editDesc, editContent, updateSkill])

  const handleCancelEdit = useCallback(() => {
    setEditingId(null)
  }, [])

  const handleAdd = useCallback(() => {
    if (!addName.trim() || !addContent.trim()) return
    addSkill(addName.trim(), addDesc.trim(), addContent.trim())
    setAddName('')
    setAddDesc('')
    setAddContent('')
    setShowAdd(false)
  }, [addName, addDesc, addContent, addSkill])

  return (
    <div className="console-list">
      <div className="console-list-header">
        <span>{skillList.length} 个技能</span>
        <div className="console-list-header-actions">
          <button
            className={`console-btn ${reloading ? 'sk-reloading' : ''}`}
            disabled={reloading}
            onClick={async () => {
              setReloading(true)
              await hydrate()
              setReloading(false)
            }}
            title="从 data/skills/ 重新加载"
          >
            {reloading ? '⟳' : '↻'}
          </button>
          <button className="console-btn primary" onClick={() => setShowAdd(true)}>
            ✚ 新增
          </button>
        </div>
      </div>

      {/* ── Add form ── */}
      {showAdd && (
        <div className="sk-add-form">
          <input
            className="sk-input"
            placeholder="技能名称（如：翻译助手）"
            value={addName}
            onChange={(e) => setAddName(e.target.value)}
          />
          <input
            className="sk-input"
            placeholder="简短描述（如：将用户输入翻译成英文）"
            value={addDesc}
            onChange={(e) => setAddDesc(e.target.value)}
          />
          <textarea
            className="sk-input sk-textarea"
            placeholder="技能指令（注入 AI 的提示词，如：当用户要求翻译时，直接输出翻译结果，不要额外解释）"
            value={addContent}
            onChange={(e) => setAddContent(e.target.value)}
          />
          <div className="sk-form-actions">
            <button className="console-btn" onClick={() => setShowAdd(false)}>取消</button>
            <button className="console-btn primary" onClick={handleAdd}>添加</button>
          </div>
        </div>
      )}

      {/* ── Empty state ── */}
      {skillList.length === 0 && !showAdd && (
        <div className="console-empty">
          <div className="console-empty-icon">⚡</div>
          <div>还没有技能</div>
          <div className="sk-empty-hint">
            技能是注入 AI 的指令，让 AI 按特定方式工作。
            <br />
            例如："用诗人的语言回答"、"翻译成英文"等。
          </div>
        </div>
      )}

      {/* ── Skill list ── */}
      {skillList.map((sk) => (
        <div key={sk.id} className={`sk-item ${!sk.enabled ? 'sk-disabled' : ''}`}>
          {editingId === sk.id ? (
            <div className="sk-edit-area">
              <input
                className="sk-input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="技能名称"
              />
              <input
                className="sk-input"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="简短描述"
              />
              <textarea
                className="sk-input sk-textarea"
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                placeholder="技能指令"
              />
              <div className="sk-form-actions">
                <button className="console-btn" onClick={handleCancelEdit}>取消</button>
                <button className="console-btn primary" onClick={handleSaveEdit}>保存</button>
              </div>
            </div>
          ) : (
            <>
              <div className="sk-body" onClick={() => toggleEnabled(sk.id)}>
                <div className="sk-header-row">
                  <span className={`sk-status-dot ${sk.enabled ? 'on' : 'off'}`} />
                  <span className="sk-name">{sk.name}</span>
                </div>
                {sk.description && <div className="sk-desc">{sk.description}</div>}
                <div className="sk-preview">{sk.content}</div>
              </div>
              <div className="sk-actions">
                <button
                  className="console-conv-del"
                  onClick={(e) => { e.stopPropagation(); handleStartEdit(sk) }}
                  title="编辑"
                >
                  ✎
                </button>
                <button
                  className="console-conv-del"
                  onClick={() => deleteSkill(sk.id)}
                  title="删除"
                >
                  ✕
                </button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
