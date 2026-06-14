/**
 * ConfigPanel — Glassmorphism API settings form.
 *
 * Overlays the orb window when in "config" mode. Fields persist
 * automatically to localStorage via Zustand middleware.
 */
import { useState, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useApiConfigStore } from '../../store/apiConfigStore'
import './ConfigPanel.css'

interface ConfigPanelProps {
  onClose: () => void
}

export function ConfigPanel({ onClose }: ConfigPanelProps) {
  const { baseUrl, apiKey, model, update } = useApiConfigStore()

  // Local form state (sync from store on mount)
  const [form, setForm] = useState({ baseUrl, apiKey, model })
  const [showKey, setShowKey] = useState(false)

  // Escape to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const handleSave = useCallback(() => {
    // Basic validation: url should not be empty
    const trimmed = {
      baseUrl: form.baseUrl.trim(),
      apiKey: form.apiKey.trim(),
      model: form.model.trim() || 'gpt-4o',
    }
    if (!trimmed.baseUrl) {
      trimmed.baseUrl = 'https://api.openai.com/v1'
    }
    update(trimmed)
    onClose()
  }, [form, update, onClose])

  // Close on overlay click
  const handleOverlayClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) onClose()
    },
    [onClose],
  )

  return (
    <AnimatePresence>
      <motion.div
        className="config-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={handleOverlayClick}
      >
        <motion.div
          className="config-panel"
          initial={{ opacity: 0, scale: 0.92, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 10 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          {/* ── Header ───────────────────────────────── */}
          <div className="config-panel-header">
            <span className="config-panel-title">⚙ Settings</span>
            <button className="config-panel-close" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>

          {/* ── API Base URL ──────────────────────────── */}
          <div className="config-panel-group">
            <label className="config-panel-label">API Base URL</label>
            <input
              className="config-panel-input"
              type="text"
              placeholder="https://api.openai.com/v1"
              value={form.baseUrl}
              onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          {/* ── API Key ───────────────────────────────── */}
          <div className="config-panel-group">
            <label className="config-panel-label">API Key</label>
            <div className="config-panel-input-wrapper">
              <input
                className="config-panel-input"
                type={showKey ? 'text' : 'password'}
                placeholder="sk-..."
                value={form.apiKey}
                onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                className="config-panel-toggle-vis"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? '🙈' : '👁'}
              </button>
            </div>
          </div>

          {/* ── Model ────────────────────────────────── */}
          <div className="config-panel-group">
            <label className="config-panel-label">Model</label>
            <input
              className="config-panel-input"
              type="text"
              placeholder="gpt-4o"
              value={form.model}
              onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          {/* ── Save ─────────────────────────────────── */}
          <button className="config-panel-save" onClick={handleSave}>
            Save
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
