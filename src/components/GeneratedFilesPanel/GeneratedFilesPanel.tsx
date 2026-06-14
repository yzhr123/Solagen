import { useState, useEffect, useCallback } from 'react'
import { loadGeneratedFiles, readGeneratedFile, deleteGeneratedFile } from '../../services/fileStorage'
import './GeneratedFilesPanel.css'

export function GeneratedFilesPanel() {
  const [files, setFiles] = useState<GeneratedFileEntry[]>([])
  const [preview, setPreview] = useState<{ fileName: string; content: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    const list = await loadGeneratedFiles()
    setFiles(list)
    setLoading(false)
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const handlePreview = useCallback(async (fileName: string) => {
    const result = await readGeneratedFile(fileName)
    if (result?.success && result.content != null) {
      setPreview({ fileName, content: result.content })
    }
  }, [])

  const handleDelete = useCallback(async (fileName: string) => {
    if (confirmDelete === fileName) {
      await deleteGeneratedFile(fileName)
      setFiles((prev) => prev.filter((f) => f.fileName !== fileName))
      setPreview((prev) => prev?.fileName === fileName ? null : prev)
      setConfirmDelete(null)
    } else {
      setConfirmDelete(fileName)
      // Auto-reset after 3s
      setTimeout(() => setConfirmDelete((cur) => cur === fileName ? null : cur), 3000)
    }
  }, [confirmDelete])

  const handleOpenExternal = useCallback((fileName: string) => {
    window.electronAPI?.openGeneratedFile?.(fileName)
  }, [])

  const fmtSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  }

  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  if (preview) {
    return (
      <div className="console-list">
        <div className="console-list-header">
          <span>{preview.fileName}</span>
          <button className="console-btn" onClick={() => setPreview(null)}>← 返回</button>
        </div>
        <div className="gf-preview">
          <pre className="gf-preview-content">{preview.content}</pre>
        </div>
      </div>
    )
  }

  return (
    <div className="console-list">
      <div className="console-list-header">
        <span>{files.length} 个文件</span>
        <button className="console-btn" onClick={refresh} title="刷新">
          ↻
        </button>
      </div>

      {files.length === 0 && !loading && (
        <div className="console-empty">
          <div className="console-empty-icon">📄</div>
          <div>还没有生成的文件</div>
          <div className="gf-empty-hint">
            让 AI 帮你生成 HTML、CSS、JS、Markdown 等文件，
            <br />
            它们会自动保存在这里。
          </div>
        </div>
      )}

      {loading && files.length === 0 && (
        <div className="console-empty">
          <div className="console-empty-icon">⋯</div>
          <div>加载中…</div>
        </div>
      )}

      {files.map((f) => (
        <div key={f.fileName} className="gf-item" onClick={() => handlePreview(f.fileName)}>
          <div className="gf-info">
            <div className="gf-name">{f.fileName}</div>
            <div className="gf-meta">
              {fmtSize(f.size)} · {fmtTime(f.createdAt)}
            </div>
          </div>
          <div className="gf-actions">
            <button
              className="console-conv-del console-conv-open"
              onClick={(e) => { e.stopPropagation(); handleOpenExternal(f.fileName) }}
              title="打开"
            >
              ↗
            </button>
            <button
              className="console-conv-del"
              onClick={(e) => { e.stopPropagation(); handleDelete(f.fileName) }}
              title={confirmDelete === f.fileName ? '确认删除' : '删除'}
            >
              {confirmDelete === f.fileName ? '确认?' : '✕'}
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
