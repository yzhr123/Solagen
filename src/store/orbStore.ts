import { create } from 'zustand'
import type { OrbVisualState, OrbSizePreset, ActivityLevel, OrbMode, UiStyle } from '../types'
import { ORB_SIZE_MAP } from '../types'

interface OrbStore extends OrbVisualState {
  /** Current size preset */
  sizePreset: OrbSizePreset
  /** Last known activity level */
  activityLevel: ActivityLevel
  /** UI mode: idle → orb only, input → show input panel, config → show settings */
  mode: OrbMode
  /** Visual theme for the floating orb */
  uiStyle: UiStyle

  // Actions
  setSize: (size: number) => void
  setSizePreset: (preset: OrbSizePreset) => void
  setOpacity: (opacity: number) => void
  setHovered: (hovered: boolean) => void
  setDragging: (dragging: boolean) => void
  setActivityLevel: (level: ActivityLevel) => void
  setMode: (mode: OrbMode) => void
  setUiStyle: (style: UiStyle) => void
  reset: () => void
}

function loadUiStyle(): UiStyle {
  try {
    const v = localStorage.getItem('solagen-ui-style')
    if (v === 'amber' || v === 'nebula' || v === 'ice-crystal' || v === 'liquid-glass' || v === 'apple-glass' || v === 'apple-glass-flow') return v
  } catch { /* ignore */ }
  return 'liquid-glass'
}

function saveUiStyle(s: UiStyle) {
  try { localStorage.setItem('solagen-ui-style', s) } catch { /* ignore */ }
}

const initialState: OrbVisualState = {
  size: ORB_SIZE_MAP.default,
  opacity: 0.85,
  isHovered: false,
  isDragging: false,
}

export const useOrbStore = create<OrbStore>((set) => ({
  ...initialState,
  sizePreset: 'default',
  activityLevel: 'idle',
  mode: 'idle',
  uiStyle: loadUiStyle(),

  setSize: (size) => set({ size }),
  setSizePreset: (preset) => set({ size: ORB_SIZE_MAP[preset], sizePreset: preset }),
  setOpacity: (opacity) => set({ opacity }),
  setHovered: (isHovered) => set({ isHovered }),
  setDragging: (isDragging) => set({ isDragging }),
  setActivityLevel: (activityLevel) => set({ activityLevel }),
  setMode: (mode) => set({ mode }),
  setUiStyle: (uiStyle) => {
    saveUiStyle(uiStyle)
    set({ uiStyle })
  },
  reset: () => set({ ...initialState, sizePreset: 'default', activityLevel: 'idle', mode: 'idle', uiStyle: loadUiStyle() }),
}))
