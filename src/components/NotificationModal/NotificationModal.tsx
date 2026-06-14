import { useCallback, useEffect } from 'react'
import { useNotificationStore } from '../../store/notificationStore'
import './NotificationModal.css'

export function NotificationModal() {
  const { visible, title, message, dismiss } = useNotificationStore()

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    },
    [dismiss],
  )

  useEffect(() => {
    if (visible) {
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }
  }, [visible, handleKeyDown])

  if (!visible) return null

  return (
    <div className="notification-overlay" onClick={dismiss}>
      <div className="notification-modal" onClick={(e) => e.stopPropagation()}>
        <div className="notification-header">
          <span className="notification-icon">🔔</span>
          <span className="notification-title">{title}</span>
        </div>
        <div className="notification-body">{message}</div>
        <button className="notification-dismiss" onClick={dismiss}>
          知道了
        </button>
      </div>
    </div>
  )
}
