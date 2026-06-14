import { useEffect, useRef } from 'react'
import { useShellStore, confirmShell, cancelShell } from '../../store/shellStore'
import './ShellConfirm.css'

export function ShellConfirm() {
  const pending = useShellStore((s) => s.pending)
  const btnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (pending) {
      const t = setTimeout(() => btnRef.current?.focus(), 100)
      return () => clearTimeout(t)
    }
  }, [pending])

  if (!pending) return null

  return (
    <div className="shell-confirm-overlay">
      <div className="shell-confirm-dialog">
        <div className="shell-confirm-header">
          <svg viewBox="0 0 20 20" fill="none" width="18" height="18" className="shell-confirm-icon">
            <path d="M10 2a8 8 0 100 16 8 8 0 000-16zm0 14a6 6 0 110-12 6 6 0 010 12z" fill="currentColor" opacity="0.3"/>
            <path d="M10 6.5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6.5z" fill="currentColor"/>
            <circle cx="10" cy="13" r="0.75" fill="currentColor"/>
          </svg>
          <span>需要确认</span>
        </div>
        <div className="shell-confirm-body">
          <div className="shell-confirm-label">即将执行以下命令：</div>
          <pre className="shell-confirm-command">{pending}</pre>
        </div>
        <div className="shell-confirm-actions">
          <button
            className="shell-confirm-btn shell-confirm-btn-cancel"
            onClick={cancelShell}
          >
            取消
          </button>
          <button
            ref={btnRef}
            className="shell-confirm-btn shell-confirm-btn-ok"
            onClick={confirmShell}
          >
            允许执行
          </button>
        </div>
      </div>
    </div>
  )
}
