/** Activity level of the user */
export type ActivityLevel = 'active' | 'idle' | 'away'

/** Aggregated activity state */
export interface ActivityState {
  level: ActivityLevel
  /** Normalized intensity 0–1 (1 = just interacted, 0 = completely idle) */
  intensity: number
}

/** Configuration for the activity monitor hook */
export interface ActivityMonitorConfig {
  idleThreshold: number
  awayThreshold: number
  tickInterval: number
}

/** Orb visual state exposed to the component tree */
export interface OrbVisualState {
  size: number
  opacity: number
  isHovered: boolean
  isDragging: boolean
}

/** Orb dimension presets */
export type OrbSizePreset = 'compact' | 'default' | 'expanded'

export const ORB_SIZE_MAP: Record<OrbSizePreset, number> = {
  compact: 70,
  default: 120,
  expanded: 180,
}

/** Modes the orb UI can be in */
export type OrbMode = 'idle' | 'input' | 'config' | 'console' | 'pomodoro' | 'task'

/** Visual theme for the orb */
export type UiStyle = 'liquid-glass' | 'amber' | 'nebula' | 'ice-crystal' | 'apple-glass' | 'apple-glass-flow'

/** API provider configuration */
export interface ApiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export const DEFAULT_API_CONFIG: ApiConfig = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o',
}
