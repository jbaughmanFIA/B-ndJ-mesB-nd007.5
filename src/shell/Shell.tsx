import { useEffect } from 'react'
import type { UISchema } from '../schema/ui'
import { WidgetView } from './Widgets'
import { useTheme } from './theme'

interface Props {
  ui: UISchema
  userName: string
  onCommand: (text: string) => void
  children: React.ReactNode
}

export function Shell({ ui, userName, onCommand, children }: Props) {
  useTheme(ui)
  const dock = ui.layout.agentPlacement
  return (
    <div className={`shell layout-${ui.layout.kind} dock-${dock}`} style={{ ['--cols' as string]: ui.layout.columns }}>
      {ui.commandBar.enabled && ui.commandBar.position === 'top' && <CommandBar placeholder={ui.commandBar.placeholder} onCommand={onCommand} />}
      <main className="surface" aria-label={ui.name}>
        <div className="widgets">
          {ui.widgets.map((w) => (
            <div key={w.id} className={`cell size-${w.size}`}>
              <WidgetView w={w} userName={userName} onSuggest={onCommand} />
            </div>
          ))}
        </div>
      </main>
      {children}
      {ui.commandBar.enabled && ui.commandBar.position === 'bottom' && <CommandBar placeholder={ui.commandBar.placeholder} onCommand={onCommand} />}
    </div>
  )
}

function CommandBar({ placeholder, onCommand }: { placeholder: string; onCommand: (t: string) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        document.getElementById('cmdbar')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <form
      className="cmdbar"
      onSubmit={(e) => {
        e.preventDefault()
        const input = e.currentTarget.elements.namedItem('cmd') as HTMLInputElement
        if (input.value.trim()) onCommand(input.value.trim())
        input.value = ''
      }}
    >
      <input id="cmdbar" name="cmd" placeholder={placeholder} aria-label="Command bar" autoComplete="off" />
      <kbd>⌘K</kbd>
    </form>
  )
}
