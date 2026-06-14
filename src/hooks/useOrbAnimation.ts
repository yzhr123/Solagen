import { useMemo } from 'react'
import type { ActivityLevel } from '../types'

export interface OrbAnimationParams {
  breathScale: number[]
  breathDuration: number
  floatY: number[]
  floatDuration: number
  orbOpacity: number
}

function getParams(level: ActivityLevel): OrbAnimationParams {
  switch (level) {
    case 'active':
      return {
        breathScale: [1, 1.015, 1],
        breathDuration: 2.5,
        floatY: [0, -2, 0],
        floatDuration: 4,
        orbOpacity: 0.5,
      }
    case 'idle':
      return {
        breathScale: [1, 1.035, 1],
        breathDuration: 4.5,
        floatY: [0, -4, 0],
        floatDuration: 6,
        orbOpacity: 0.8,
      }
    case 'away':
      return {
        breathScale: [1, 1.05, 1],
        breathDuration: 6,
        floatY: [0, -6, 0],
        floatDuration: 8,
        orbOpacity: 0.95,
      }
  }
}

export function useOrbAnimation(activityLevel: ActivityLevel): OrbAnimationParams {
  return useMemo(() => getParams(activityLevel), [activityLevel])
}
