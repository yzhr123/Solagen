import { create } from 'zustand'

interface NotificationState {
  visible: boolean
  title: string
  message: string
  show: (title: string, message: string) => void
  dismiss: () => void
}

export const useNotificationStore = create<NotificationState>((set) => ({
  visible: false,
  title: '',
  message: '',
  show: (title, message) => set({ visible: true, title, message }),
  dismiss: () => set({ visible: false }),
}))
