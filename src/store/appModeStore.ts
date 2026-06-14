import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type AppMode = 'orb' | 'dialog'

interface AppModeStore {
  mode: AppMode
  dialogStoreMode: boolean
  switchMode: () => void
  setMode: (mode: AppMode) => void
  setDialogStoreMode: (open: boolean) => void
}

const ORB_W = 120
const ORB_H = 120
const DIALOG_W = 800
const DIALOG_H = 600

export const useAppModeStore = create<AppModeStore>()(
  persist(
    (set, get) => ({
      mode: 'orb',
      dialogStoreMode: false,

      switchMode: () => {
        const next = get().mode === 'orb' ? 'dialog' : 'orb'
        set({ mode: next })
        applyWindowMode(next)
      },

      setMode: (mode: AppMode) => {
        set({ mode })
        applyWindowMode(mode)
      },

      setDialogStoreMode: (open: boolean) => {
        set({ dialogStoreMode: open })
      },
    }),
    {
      name: 'solagen-app-mode',
      partialize: (state) => ({ mode: state.mode }),
    },
  ),
)

function applyWindowMode(mode: AppMode) {
  const { electronAPI } = window
  if (!electronAPI) return

  if (mode === 'dialog') {
    electronAPI.setResizable(true)
    electronAPI.resize(DIALOG_W, DIALOG_H)
    requestAnimationFrame(() => electronAPI.centerWindow())
  }
  // Orb mode: AuraOrb handles its own sizing
}
