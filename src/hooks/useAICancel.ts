import { useCallback, useEffect, useRef, useState } from 'react'
import { abortActiveRequest } from '../services/api'

interface AICancelState {
  /** Whether to show the "再按 Esc 暂停" hint */
  showCancelHint: boolean
  /** Triggers loading to show a hint that Esc can cancel */
  primeCancel: () => void
}

/**
 * Hook for Esc-to-cancel AI response.
 *
 * Flow:
 *   1. When AI is loading, first Esc press → primeCancel → hint appears
 *   2. If 3s pass without a second Esc → hint auto-dismisses
 *   3. Second Esc within 3s → abortActiveRequest() → AI stops
 */
export function useAICancel(isLoading: boolean): AICancelState {
  const [showCancelHint, setShowCancelHint] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout>>()

  // Reset hint when loading ends
  useEffect(() => {
    if (!isLoading) {
      setShowCancelHint(false)
      clearTimeout(timerRef.current)
    }
  }, [isLoading])

  // Global keydown listener for Esc
  useEffect(() => {
    if (!isLoading) return

    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return

      if (showCancelHint) {
        // Second Esc → abort
        e.preventDefault()
        clearTimeout(timerRef.current)
        setShowCancelHint(false)
        abortActiveRequest()
      } else {
        // First Esc → prime cancel
        e.preventDefault()
        setShowCancelHint(true)
        clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => setShowCancelHint(false), 3000)
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isLoading, showCancelHint])

  const primeCancel = useCallback(() => {
    setShowCancelHint(true)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setShowCancelHint(false), 3000)
  }, [])

  return { showCancelHint, primeCancel }
}
