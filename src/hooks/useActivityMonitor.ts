import { useEffect, useRef, useState } from 'react'
import type { ActivityLevel, ActivityState, ActivityMonitorConfig } from '../types'

const DEFAULT_CONFIG: ActivityMonitorConfig = {
  idleThreshold: 3000,
  awayThreshold: 15000,
  tickInterval: 1000, // only check every 1s instead of 200ms
}

// Desktop-only events: no touchstart
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel'] as const

export function useActivityMonitor(
  config: Partial<ActivityMonitorConfig> = {},
): ActivityState {
  const { idleThreshold, awayThreshold, tickInterval } = {
    ...DEFAULT_CONFIG,
    ...config,
  }

  const lastActivity = useRef(Date.now())
  const currentLevel = useRef<ActivityLevel>('idle')
  const [level, setLevel] = useState<ActivityLevel>('idle')

  // Subscribe to user input events
  useEffect(() => {
    const handleEvent = () => {
      lastActivity.current = Date.now()
      if (currentLevel.current !== 'active') {
        currentLevel.current = 'active'
        setLevel('active')
      }
    }

    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, handleEvent, { passive: true })
    }
    return () => {
      for (const evt of ACTIVITY_EVENTS) {
        window.removeEventListener(evt, handleEvent)
      }
    }
  }, [])

  // Polling tick — only triggers setState on ACTUAL level transition
  useEffect(() => {
    const id = setInterval(() => {
      const elapsed = Date.now() - lastActivity.current

      if (elapsed < idleThreshold) {
        // still active
        if (currentLevel.current !== 'active') {
          currentLevel.current = 'active'
          setLevel('active')
        }
        return
      }

      if (elapsed < awayThreshold) {
        // idle
        if (currentLevel.current !== 'idle') {
          currentLevel.current = 'idle'
          setLevel('idle')
        }
        return
      }

      // away
      if (currentLevel.current !== 'away') {
        currentLevel.current = 'away'
        setLevel('away')
      }
    }, tickInterval)

    return () => clearInterval(id)
  }, [idleThreshold, awayThreshold, tickInterval])

  // Derive intensity from level for callers that want it
  const intensity = level === 'active' ? 1 : level === 'idle' ? 0.5 : 0

  return { level, intensity }
}
