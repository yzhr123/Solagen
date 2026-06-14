import { useEffect, useRef } from 'react'
import { useScheduleStore } from '../store/scheduleStore'
import { useNotificationStore } from '../store/notificationStore'
import { useOrbStore } from '../store/orbStore'

/**
 * Checks every 10 seconds for due schedules.
 * When one fires: shows a notification popup and pops up the orb.
 */
export function useScheduler() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    intervalRef.current = setInterval(() => {
      const due = useScheduleStore.getState().getDueSchedules()
      if (due.length === 0) return

      for (const sched of due) {
        // Mark triggered to prevent re-fire
        useScheduleStore.getState().markTriggered(sched.id)

        // Show notification popup
        useNotificationStore.getState().show(sched.title, sched.message)

        // Pop up the orb to draw attention
        useOrbStore.getState().setMode('input')
      }
    }, 10_000)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [])
}
