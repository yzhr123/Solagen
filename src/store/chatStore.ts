import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createFileStorage } from './fileStorage'

export interface ChatEntry {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

export interface Conversation {
  id: string
  title: string
  messages: ChatEntry[]
  createdAt: number
  summary?: string
  folderId?: string
  titleCustomized?: boolean
}

export interface ConvFolder {
  id: string
  name: string
  createdAt: number
}

interface ChatStore {
  conversations: Record<string, Conversation>
  folders: Record<string, ConvFolder>
  activeConvId: string | null
  isExpanded: boolean
  isLoading: boolean
  thought: string | null  // kept for backward compat; use thoughts[]
  thoughts: string[]       // accumulated thought steps

  // Actions
  createConversation: () => string
  deleteConversation: (id: string) => void
  switchConversation: (id: string) => void
  addMessage: (role: 'user' | 'assistant', content: string) => void
  clearActiveMessages: () => void
  setExpanded: (expanded: boolean) => void
  toggleExpanded: () => void
  setLoading: (loading: boolean) => void
  setThought: (thought: string | null) => void
  addThought: (thought: string) => void
  clearThoughts: () => void
  setConversationTitle: (convId: string, title: string) => void
  setConversationFolder: (convId: string, folderId: string | undefined) => void
  createFolder: (name: string) => string
  renameFolder: (folderId: string, name: string) => void
  deleteFolder: (folderId: string) => void
  setSummary: (convId: string, summary: string) => void
}

let convCounter = 0

function makeConvId(): string {
  return `conv_${++convCounter}_${Date.now()}`
}
function makeMsgId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function deriveTitle(messages: ChatEntry[]): string {
  const first = messages.find((m) => m.role === 'user')
  if (!first) return '新对话'
  const raw = first.content.trim()
  return raw.length > 24 ? raw.slice(0, 24) + '…' : raw
}

export const useChatStore = create<ChatStore>()(
  persist(
    (set, get) => ({
      conversations: {},
      folders: {},
      activeConvId: null,
      isExpanded: false,
      isLoading: false,
      thought: null,
      thoughts: [],

      createConversation: () => {
        const id = makeConvId()
        const conv: Conversation = {
          id,
          title: '新对话',
          messages: [],
          createdAt: Date.now(),
        }
        set((s) => ({
          conversations: { ...s.conversations, [id]: conv },
          activeConvId: id,
          isExpanded: false,
        }))
        return id
      },

      deleteConversation: (id: string) => {
        set((s) => {
          const rest = { ...s.conversations }
          delete rest[id]
          const entries = Object.values(rest)
          return {
            conversations: rest,
            activeConvId:
              s.activeConvId === id
                ? entries.length > 0
                  ? entries[entries.length - 1].id
                  : null
                : s.activeConvId,
            isExpanded: entries.length > 0 ? s.isExpanded : false,
          }
        })
      },

      switchConversation: (id: string) => {
        set({ activeConvId: id, isExpanded: true })
      },

      addMessage: (role, content) => {
        const state = get()
        let convId = state.activeConvId

        // Auto-create conversation if none active
        if (!convId) {
          const newId = makeConvId()
          const newConv: Conversation = {
            id: newId,
            title: '新对话',
            messages: [],
            createdAt: Date.now(),
          }
          set((s) => ({
            conversations: { ...s.conversations, [newId]: newConv },
            activeConvId: newId,
          }))
          convId = newId
        }

        const entry: ChatEntry = {
          id: makeMsgId(),
          role,
          content,
          timestamp: Date.now(),
        }

        set((s) => {
          const conv = s.conversations[convId!]
          if (!conv) return s
          const updatedMessages = [...conv.messages, entry]
          return {
            conversations: {
              ...s.conversations,
              [convId!]: {
                ...conv,
                messages: updatedMessages,
                title: conv.titleCustomized ? conv.title : deriveTitle(updatedMessages),
              },
            },
          }
        })
      },

      clearActiveMessages: () => {
        const state = get()
        if (!state.activeConvId) return
        set((s) => {
          const conv = s.conversations[state.activeConvId!]
          if (!conv) return s
          return {
            conversations: {
              ...s.conversations,
              [state.activeConvId!]: { ...conv, messages: [], title: '新对话', titleCustomized: undefined },
            },
          }
        })
      },

      setExpanded: (isExpanded) => set({ isExpanded }),
      toggleExpanded: () => set((s) => ({ isExpanded: !s.isExpanded })),
      setLoading: (isLoading) => set({ isLoading }),
      setThought: (thought) => set({ thought }),
      addThought: (thought) => set((s) => ({ thoughts: [...s.thoughts, thought] })),
      clearThoughts: () => set({ thoughts: [], thought: null }),

      setConversationTitle: (convId, title) => {
        set((s) => {
          const conv = s.conversations[convId]
          if (!conv) return s
          return {
            conversations: {
              ...s.conversations,
              [convId]: { ...conv, title, titleCustomized: true },
            },
          }
        })
      },

      setConversationFolder: (convId, folderId) => {
        set((s) => {
          const conv = s.conversations[convId]
          if (!conv) return s
          return {
            conversations: {
              ...s.conversations,
              [convId]: { ...conv, folderId },
            },
          }
        })
      },

      createFolder: (name) => {
        const id = `folder_${Date.now()}`
        set((s) => ({
          folders: { ...s.folders, [id]: { id, name, createdAt: Date.now() } },
        }))
        return id
      },

      renameFolder: (folderId, name) => {
        set((s) => {
          const f = s.folders[folderId]
          if (!f) return s
          return { folders: { ...s.folders, [folderId]: { ...f, name } } }
        })
      },

      deleteFolder: (folderId) => {
        set((s) => {
          const rest = { ...s.folders }
          delete rest[folderId]
          // Move conversations in this folder back to root
          const convs = { ...s.conversations }
          for (const id of Object.keys(convs)) {
            if (convs[id].folderId === folderId) {
              convs[id] = { ...convs[id], folderId: undefined }
            }
          }
          return { folders: rest, conversations: convs }
        })
      },

      setSummary: (convId, summary) => {
        set((s) => {
          const conv = s.conversations[convId]
          if (!conv) return s
          return {
            conversations: {
              ...s.conversations,
              [convId]: { ...conv, summary },
            },
          }
        })
      },
    }),
    {
      name: 'solagen-chat-store',
      storage: createFileStorage('solagen-chat-store'),
      partialize: (state) => ({
        conversations: state.conversations,
        folders: state.folders,
        activeConvId: state.activeConvId,
      }),
    },
  ),
)
