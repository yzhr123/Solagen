import { useState, useEffect } from 'react'
import { useStoreItemStore, type StoreItem } from '../../store/storeItemStore'
import './StorePanel.css'

function isImagePath(v: string) { return v.includes('/') || v.includes('\\') || /^[A-Z]:/i.test(v) }

function ImageIcon({ path, size }: { path: string; size: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    window.electronAPI?.readImageAsDataUrl(path).then((data) => {
      if (data) setSrc(data)
    })
  }, [path])
  if (!src) return <div className="sp-card-img" style={{ width: size, height: size, borderRadius: 6, background: 'rgba(255,255,255,0.06)' }} />
  return <img src={src} alt="" className="sp-card-img" style={{ width: size, height: size }} />
}

function IconRender({ icon, size }: { icon: string; size?: number }) {
  const s = size || 32
  return isImagePath(icon)
    ? <ImageIcon path={icon} size={s} />
    : <span style={{ fontSize: s }}>{icon}</span>
}

export function StorePanel({ onClose }: { onClose: () => void }) {
  const items = useStoreItemStore((s) => s.items)
  const addItem = useStoreItemStore((s) => s.addItem)
  const updateItem = useStoreItemStore((s) => s.updateItem)
  const deleteItem = useStoreItemStore((s) => s.deleteItem)
  const touchItem = useStoreItemStore((s) => s.touchItem)
  const getItems = useStoreItemStore((s) => s.getItems)
  const itemList = getItems()

  const [selected, setSelected] = useState<StoreItem | null>(null)
  const [editing, setEditing] = useState<StoreItem | null>(null)
  const [showAdd, setShowAdd] = useState(false)

  const [formName, setFormName] = useState('')
  const [formDesc, setFormDesc] = useState('')
  const [formPath, setFormPath] = useState('')
  const [formIcon, setFormIcon] = useState('🧩')
  const [formCat, setFormCat] = useState('tool')
  const [formColor, setFormColor] = useState('')

  const resetForm = () => { setFormName(''); setFormDesc(''); setFormPath(''); setFormIcon('🧩'); setFormCat('tool'); setFormColor('') }

  const pickImage = async () => {
    const path = await window.electronAPI?.pickIconFile()
    if (path) setFormIcon(path)
  }

  const handleAdd = () => {
    if (!formName.trim() || !formPath.trim()) return
    addItem({ name: formName.trim(), description: formDesc.trim(), path: formPath.trim(), icon: formIcon, category: formCat, color: formColor })
    resetForm(); setShowAdd(false)
  }

  const handleEdit = () => {
    if (!editing || !formName.trim()) return
    updateItem(editing.id, { name: formName.trim(), description: formDesc.trim(), path: formPath.trim(), icon: formIcon, category: formCat, color: formColor })
    setEditing(null); setSelected(null)
  }

  const openEdit = (item: StoreItem) => {
    setEditing(item); setFormName(item.name); setFormDesc(item.description); setFormPath(item.path); setFormIcon(item.icon); setFormCat(item.category); setFormColor(item.color || '')
  }

  const launchItem = (item: StoreItem) => {
    touchItem(item.id)
    window.electronAPI?.openDir(item.path)
  }

  if (selected) {
    const s = selected
    return (
      <div className="sp-detail">
        <div className="sp-detail-header">
          <button className="sp-btn" onClick={() => setSelected(null)}>← 返回</button>
          <div style={{ flex: 1 }} />
          <button className="sp-btn" onClick={() => { openEdit(s); setSelected(null) }}>编辑</button>
          <button className="sp-btn sp-btn-danger" onClick={() => { deleteItem(s.id); setSelected(null) }}>删除</button>
        </div>
        <div className="sp-detail-icon"><IconRender icon={s.icon} size={56} /></div>
        <div className="sp-detail-name">{s.name}</div>
        <div className="sp-detail-cat">{s.category === 'app' ? '应用' : s.category === 'tool' ? '工具' : 'Agent'}</div>
        <div className="sp-detail-desc">{s.description || '暂无描述'}</div>
        <div className="sp-detail-path">{s.path}</div>
        <button className="sp-btn sp-btn-primary" onClick={() => launchItem(s)}>🚀 启动</button>
      </div>
    )
  }

  if (editing || showAdd) {
    const isEdit = !!editing
    return (
      <div className="sp-form">
        <div className="sp-form-title">{isEdit ? '编辑' : '添加'}项目</div>
        <input className="sp-input" placeholder="名称" value={formName} onChange={(e) => setFormName(e.target.value)} />
        <textarea className="sp-input sp-textarea" placeholder="描述" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} rows={2} />
        <input className="sp-input" placeholder="路径（如 D:/app.exe 或 C:/Users/.../app.lnk）" value={formPath} onChange={(e) => setFormPath(e.target.value)} />
        <div className="sp-form-row">
          <input className="sp-input" style={{ flex: 1 }} placeholder="图标（emoji 或图片路径）" value={formIcon} onChange={(e) => setFormIcon(e.target.value)} />
          <button className="sp-btn" onClick={pickImage}>📁 选择图片</button>
        </div>
        <div className="sp-form-row">
          <span className="sp-icon-preview"><IconRender icon={formIcon} size={24} /></span>
          <select className="sp-select" value={formCat} onChange={(e) => setFormCat(e.target.value)}>
            <option value="tool">工具</option>
            <option value="app">应用</option>
            <option value="agent">Agent</option>
          </select>
        </div>
        <div className="sp-form-row">
          <span className="sp-color-label">卡片颜色</span>
          {['', 'green', 'orange', 'red'].map((c) => (
            <button key={c} className={`sp-color-btn${formColor === c ? ' active' : ''}${c ? ' sp-color-' + c : ''}`} onClick={() => setFormColor(c)}>
              {c === 'green' ? '  ' : c === 'orange' ? '  ' : c === 'red' ? '  ' : '  '}
            </button>
          ))}
        </div>
        <div className="sp-form-actions">
          <button className="sp-btn" onClick={() => { setShowAdd(false); setEditing(null); resetForm() }}>取消</button>
          <button className="sp-btn sp-btn-primary" onClick={isEdit ? handleEdit : handleAdd}>{isEdit ? '保存' : '添加'}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="sp-panel">
      <div className="sp-header">
        <span className="sp-title">Store</span>
        <button className="sp-btn sp-btn-primary" onClick={() => { resetForm(); setShowAdd(true) }}>✚ 添加</button>
      </div>
      {itemList.length === 0 ? (
        <div className="sp-empty">暂无项目，点击右上角添加</div>
      ) : (
        <div className="sp-grid">
          {itemList.map((item) => (
            <div key={item.id} className={`sp-card${item.color ? ' sp-card-' + item.color : ''}`} onClick={() => setSelected(item)} onDoubleClick={() => launchItem(item)}>
              <div className="sp-card-icon"><IconRender icon={item.icon} size={32} /></div>
              <div className="sp-card-name">{item.name}</div>
              <div className="sp-card-desc">{item.description || item.path}</div>
              <div className="sp-card-cat">{item.category === 'app' ? '应用' : item.category === 'tool' ? '工具' : 'Agent'}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
