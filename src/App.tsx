import { useEffect } from 'react'
import { AuraOrb } from './components/AuraOrb/AuraOrb'
import { DialogLayout } from './components/DialogLayout/DialogLayout'
import { ConfigPanel } from './components/ConfigPanel/ConfigPanel'
import { ConsolePanel } from './components/ConsolePanel/ConsolePanel'
import { NotificationModal } from './components/NotificationModal/NotificationModal'
import { ShellConfirm } from './components/ShellConfirm/ShellConfirm'
import { useOrbStore } from './store/orbStore'
import { useAppModeStore } from './store/appModeStore'
import { useMemoryStore } from './store/memoryStore'
import { useSkillStore } from './store/skillStore'
import { useScheduler } from './hooks/useScheduler'
import './App.css'

function App() {
  const mode = useOrbStore((s) => s.mode)
  const setMode = useOrbStore((s) => s.setMode)
  const appMode = useAppModeStore((s) => s.mode)
  const hydrateMemories = useMemoryStore((s) => s.hydrate)
  const hydrateSkills = useSkillStore((s) => s.hydrate)

  useScheduler()

  useEffect(() => {
    hydrateMemories()
    hydrateSkills()
  }, [hydrateMemories, hydrateSkills])

  // Sync window geometry to persisted mode on mount
  useEffect(() => {
    useAppModeStore.getState().setMode(appMode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (appMode === 'dialog') {
    return (
      <>
        <DialogLayout />
        <ShellConfirm />
      </>
    )
  }

  return (
    <>
      <AuraOrb />
      {mode === 'config' && <ConfigPanel onClose={() => setMode('idle')} />}
      <ConsolePanel />
      <NotificationModal />
      <ShellConfirm />
    </>
  )
}

export default App
