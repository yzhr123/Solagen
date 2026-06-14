/**
 * Pomodoro timer service — runs independently of React component lifecycle.
 * Subscribes to state changes; the component can mount/unmount freely.
 */

import { pomodoroStorage, makeRecordId, todayDateStr } from './pomodoroStorage'

export type PomodoroPhase = 'work' | 'break'
export type PomodoroStatus = 'idle' | 'running' | 'paused' | 'done'
export type TimerMode = 'countdown' | 'stopwatch'

export interface PomodoroState {
  mode: TimerMode
  phase: PomodoroPhase
  status: PomodoroStatus
  remaining: number
  total: number
}

type Listener = (state: PomodoroState) => void

const MIN_MINUTES = 1
const MAX_WORK_MINUTES = 99
const MAX_BREAK_MINUTES = 30

class PomodoroServiceImpl {
  private mode: TimerMode = 'countdown'
  private phase: PomodoroPhase = 'work'
  private status: PomodoroStatus = 'idle'
  private remaining = 25 * 60
  private workTime = 25 * 60
  private breakTime = 5 * 60
  private listeners = new Set<Listener>()
  private completeListeners = new Set<() => void>()
  private intervalId: ReturnType<typeof setInterval> | null = null
  /** Tag label for the current (or next) work session. */
  private _currentTag = '工作'
  private _currentTaskId: string | undefined
  private _currentTaskTitle: string | undefined

  /** Whether a background timer is active (running or paused). */
  get isActive(): boolean {
    return this.status === 'running' || this.status === 'paused'
  }

  get total(): number {
    if (this.mode === 'stopwatch') return 0
    return this.phase === 'work' ? this.workTime : this.breakTime
  }

  setMode(mode: TimerMode): void {
    this.clearTick()
    this.mode = mode
    this.status = 'idle'
    this.remaining = mode === 'stopwatch' ? 0 : this.total
    this.emit()
  }

  get state(): PomodoroState {
    return {
      mode: this.mode,
      phase: this.phase,
      status: this.status,
      remaining: this.remaining,
      total: this.total,
    }
  }

  get currentTag(): string {
    return this._currentTag
  }

  setCurrentTag(tag: string): void {
    this._currentTag = tag
  }

  setCurrentTask(id: string | undefined, title: string | undefined): void {
    this._currentTaskId = id
    this._currentTaskTitle = title
  }

  clearTask(): void {
    this._currentTaskId = undefined
    this._currentTaskTitle = undefined
  }

  get currentTaskId(): string | undefined {
    return this._currentTaskId
  }

  get currentTaskTitle(): string | undefined {
    return this._currentTaskTitle
  }

  /** Reset timer to work phase with the given total minutes (idle). */
  setWorkMinutes(minutes: number): void {
    this.clearTick()
    this.phase = 'work'
    this.workTime = minutes * 60
    this.remaining = this.workTime
    this.status = 'idle'
    this.emit()
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.state)
    return () => this.listeners.delete(fn)
  }

  /** Called when a work or break cycle finishes. */
  onComplete(fn: () => void): () => void {
    this.completeListeners.add(fn)
    return () => this.completeListeners.delete(fn)
  }

  private emit(): void {
    const s = this.state
    this.listeners.forEach((fn) => fn(s))
  }

  start(): void {
    if (this.status === 'running') return

    if (this.mode === 'stopwatch') {
      if (this.status === 'done') this.remaining = 0
      this.status = 'running'
      this.emit()
      this.clearTick()
      this.intervalId = setInterval(() => {
        this.remaining++
        this.emit()
      }, 1000)
      return
    }

    // Countdown
    if (this.status === 'done') {
      this.remaining = this.total
    }
    this.status = 'running'
    this.emit()
    this.clearTick()
    this.intervalId = setInterval(() => {
      this.remaining--
      if (this.remaining <= 0) {
        this.remaining = 0
        this.status = 'done'
        this.clearTick()
        this.emit()
        this.handleComplete()
        return
      }
      this.emit()
    }, 1000)
  }

  pause(): void {
    this.clearTick()
    this.status = 'paused'
    this.emit()
  }

  reset(): void {
    this.clearTick()
    this.remaining = this.mode === 'stopwatch' ? 0 : this.total
    this.status = 'idle'
    this.emit()
  }

  /** Stop stopwatch, save record, and reset to idle. No-op in countdown mode. */
  stop(): void {
    if (this.mode !== 'stopwatch') return
    this.clearTick()
    const elapsed = this.remaining
    this.remaining = 0
    this.status = 'idle'
    this.emit()
    if (elapsed > 0) this.handleStopwatchComplete(elapsed)
  }

  switchPhase(): void {
    this.clearTick()
    this.phase = this.phase === 'work' ? 'break' : 'work'
    this.remaining = this.total
    this.status = 'idle'
    this.emit()
  }

  /**
   * Adjust the current phase's total time by delta minutes.
   * Only works when idle (not running/paused/done).
   * Cannot go below 1 min or above per-phase limit.
   */
  adjustTime(deltaMinutes: number): void {
    if (this.status !== 'idle') return

    const currentTotal = this.total
    const currentMinutes = Math.round(currentTotal / 60)
    const newMinutes = Math.max(MIN_MINUTES, Math.min(
      this.phase === 'work' ? MAX_WORK_MINUTES : MAX_BREAK_MINUTES,
      currentMinutes + deltaMinutes,
    ))
    const newTotal = newMinutes * 60

    // Update both the stored time and the remaining
    if (this.phase === 'work') {
      this.workTime = newTotal
    } else {
      this.breakTime = newTotal
    }
    this.remaining = newTotal
    this.emit()
  }

  private clearTick(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
  }

  private handleStopwatchComplete(elapsed: number): void {
    const roundedMinutes = Math.floor(elapsed / 60)
    const duration = roundedMinutes * 60

    if (duration > 0 && window.electronAPI?.readStoreState) {
      pomodoroStorage.add({
        id: makeRecordId(),
        date: todayDateStr(),
        tag: this._currentTag,
        duration,
        phase: 'work',
        completedAt: Date.now(),
        taskId: this._currentTaskId,
        taskTitle: this._currentTaskTitle,
      })
    }

    this.completeListeners.forEach((fn) => fn())
  }

  private handleComplete(): void {
    const isWork = this.phase === 'work'
    const msg = isWork
      ? { title: '🍅 番茄钟完成！', body: '休息一下吧～' }
      : { title: '☕ 休息结束', body: '继续工作吧！' }

    document.title = msg.title

    if (isWork && window.electronAPI?.readStoreState) {
      pomodoroStorage.add({
        id: makeRecordId(),
        date: todayDateStr(),
        tag: this._currentTag,
        duration: this.workTime,
        phase: 'work',
        completedAt: Date.now(),
        taskId: this._currentTaskId,
        taskTitle: this._currentTaskTitle,
      })
    }

    // Notify listeners (e.g. to auto-open the pomodoro panel)
    this.completeListeners.forEach((fn) => fn())

    if (window.electronAPI?.showNotification) {
      window.electronAPI.showNotification(msg.title, msg.body)
    }

    // Restore title after a while
    setTimeout(() => {
      if (document.title === msg.title) document.title = 'Solagen'
    }, 10_000)
  }
}

/** Singleton — survives component mounts/unmounts. */
export const pomodoroService = new PomodoroServiceImpl()
