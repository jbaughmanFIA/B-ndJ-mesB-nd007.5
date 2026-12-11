import { useEffect, useState } from 'react'
import type { InterviewAnswers, UXP } from './schema/uxp'
import type { UISchema } from './schema/ui'
import { Router, detectProviders, getApiKey, setApiKey, type ProviderStatus, type ProviderId } from './agent/provider'
import { loadState, saveState, clearState, type PersistedState, type AuditEntry } from './agent/store'
import { Wizard } from './wizard/Wizard'
import { Shell } from './shell/Shell'
import { AgentPanel, type ChatMessage } from './shell/AgentPanel'

type Phase = { kind: 'boot' } | { kind: 'wizard' } | { kind: 'generating'; log: string[] } | { kind: 'shell' }

function greeting(ui: UISchema, uxp: UXP): string {
  const n = uxp.userName
  switch (ui.agent.tone) {
    case 'concise':
      return `${ui.name} is ready. ${ui.rationale}`
    case 'playful':
      return `Ta-da, ${n}! I call this one "${ui.name}". ${ui.rationale} Tell me what to tweak.`
    case 'formal':
      return `Good day, ${n}. Your experience "${ui.name}" has been prepared. ${ui.rationale}`
    default:
      return `Here you go, ${n} — I'm calling this "${ui.name}". ${ui.rationale} Just tell me if anything feels off.`
  }
}

export default function App() {
  const [status, setStatus] = useState<ProviderStatus>({ cloud: 'no-key', nano: 'unsupported' })
  const [phase, setPhase] = useState<Phase>({ kind: 'boot' })
  const [state, setState] = useState<PersistedState | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<UISchema[]>([])
  const [showSettings, setShowSettings] = useState(false)
  const [showInspect, setShowInspect] = useState(false)

  useEffect(() => {
    detectProviders().then((s) => {
      setStatus(s)
      const saved = loadState()
      if (saved) {
        setState(saved)
        setMessages([{ role: 'agent', text: `Welcome back, ${saved.uxp.userName}.` }])
        setPhase({ kind: 'shell' })
      } else {
        setPhase({ kind: 'wizard' })
      }
    })
  }, [])

  const commit = (next: PersistedState) => {
    setState(next)
    saveState(next)
  }
  const audit = (s: PersistedState, e: Omit<AuditEntry, 'at'>): PersistedState => ({ ...s, audit: [...s.audit, { at: Date.now(), ...e }].slice(-200) })

  async function build(answers: InterviewAnswers) {
    const router = new Router(status)
    const log: string[] = []
    const push = (l: string) => {
      log.push(l)
      setPhase({ kind: 'generating', log: [...log] })
    }
    const onErr = (id: ProviderId, e: unknown) => push(`  ${id} failed: ${(e as Error).message?.slice(0, 120)} → falling back`)

    push('Interpreting your answers into a profile…')
    const uxpT = await router.generateUXP(answers, onErr)
    push(`  profile ready via ${uxpT.provider} (${uxpT.ms} ms)`)
    push('Composing your experience…')
    const uiT = await router.generateUI(uxpT.value, onErr)
    push(`  "${uiT.value.name}" via ${uiT.provider} (${uiT.ms} ms)`)

    let s: PersistedState = { uxp: uxpT.value, baselineUI: uiT.value, ui: uiT.value, audit: [], memories: [] }
    s = audit(s, { kind: 'generate-uxp', provider: uxpT.provider, ms: uxpT.ms, summary: 'Built your profile from the interview' })
    s = audit(s, { kind: 'generate-ui', provider: uiT.provider, ms: uiT.ms, summary: `Composed "${uiT.value.name}"` })
    commit(s)
    setMessages([{ role: 'agent', text: greeting(uiT.value, uxpT.value) }])
    setHistory([])
    await new Promise((r) => setTimeout(r, 500))
    setPhase({ kind: 'shell' })
  }

  async function send(text: string) {
    if (!state || busy) return
    setMessages((m) => [...m, { role: 'user', text }])
    setBusy(true)
    try {
      const router = new Router(status)
      const r = await router.applyDelta(state.uxp, state.ui, text)
      const { ui, explanation, uxpUpdates } = r.value
      const changed = JSON.stringify(ui) !== JSON.stringify(state.ui)
      const needsConfirm = changed && state.ui.agent.confirmLevel === 'high'
      if (needsConfirm) {
        setMessages((m) => [...m, { role: 'agent', text: explanation, pending: { ui, explanation } }])
        commit(audit(state, { kind: 'delta', provider: r.provider, ms: r.ms, summary: `Proposed: ${explanation}` }))
      } else {
        if (changed) setHistory((h) => [...h, state.ui])
        let s = { ...state, ui, memories: [...new Set([...state.memories, ...uxpUpdates])] }
        s = audit(s, { kind: 'delta', provider: r.provider, ms: r.ms, summary: explanation })
        commit(s)
        setMessages((m) => [...m, { role: 'agent', text: explanation }])
      }
    } catch (e) {
      setMessages((m) => [...m, { role: 'agent', text: `Something went wrong: ${(e as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  function confirm(accept: boolean) {
    if (!state) return
    const idx = messages.findIndex((m) => m.pending)
    if (idx < 0) return
    const pending = messages[idx].pending!
    const nextMsgs = messages.map((m, i) => (i === idx ? { ...m, pending: undefined } : m))
    if (accept) {
      setHistory((h) => [...h, state.ui])
      commit(audit({ ...state, ui: pending.ui }, { kind: 'confirm', summary: `Confirmed: ${pending.explanation}` }))
      setMessages([...nextMsgs, { role: 'agent', text: 'Done.' }])
    } else {
      commit(audit(state, { kind: 'confirm', summary: 'Declined a proposed change' }))
      setMessages([...nextMsgs, { role: 'agent', text: 'Okay, left it as it was.' }])
    }
  }

  function undo() {
    if (!state || !history.length) return
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    commit(audit({ ...state, ui: prev }, { kind: 'reset', summary: 'Undid the last change' }))
    setMessages((m) => [...m, { role: 'agent', text: 'Undone.' }])
  }

  function reset() {
    if (!state) return
    setHistory((h) => [...h, state.ui])
    commit(audit({ ...state, ui: state.baselineUI }, { kind: 'reset', summary: 'Reset to your baseline experience' }))
    setMessages((m) => [...m, { role: 'agent', text: `Back to "${state.baselineUI.name}".` }])
  }

  function startOver() {
    clearState()
    setState(null)
    setMessages([])
    setHistory([])
    setPhase({ kind: 'wizard' })
  }

  const settings = showSettings && (
    <Settings
      status={status}
      onClose={async () => {
        setShowSettings(false)
        setStatus(await detectProviders())
      }}
    />
  )

  if (phase.kind === 'boot') return <div className="center muted">Starting…</div>

  if (phase.kind === 'wizard')
    return (
      <>
        <Wizard status={status} onComplete={build} onOpenSettings={() => setShowSettings(true)} />
        {settings}
      </>
    )

  if (phase.kind === 'generating')
    return (
      <div className="center generating">
        <div className="orb" aria-hidden />
        <ul>
          {phase.log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </div>
    )

  if (!state) return null
  return (
    <>
      <Shell ui={state.ui} userName={state.uxp.userName} onCommand={send}>
        <AgentPanel
          ui={state.ui}
          messages={messages}
          busy={busy}
          audit={state.audit}
          memories={state.memories}
          canUndo={history.length > 0}
          onSend={send}
          onConfirm={confirm}
          onUndo={undo}
          onReset={reset}
          onStartOver={startOver}
          onOpenSettings={() => setShowSettings(true)}
          onInspect={() => setShowInspect(true)}
        />
      </Shell>
      {settings}
      {showInspect && <Inspect state={state} onClose={() => setShowInspect(false)} />}
    </>
  )
}

function Settings({ status, onClose }: { status: ProviderStatus; onClose: () => void }) {
  const [key, setKey] = useState(getApiKey())
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Model settings" onClick={(e) => e.stopPropagation()}>
        <h2>Models</h2>
        <p className="muted">
          On-device (Chrome Prompt API / Gemini Nano): <strong>{status.nano}</strong>
          {status.nano === 'unsupported' && ' — needs Chrome 138+ with built-in AI; on Chromebook Plus it is on by default.'}
        </p>
        <label className="field">
          <span>Gemini API key (stored only in this browser)</span>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" autoComplete="off" />
        </label>
        <p className="muted">No key? Everything still works through the deterministic fallback so you can test the loop.</p>
        <div className="row end">
          <button
            type="button"
            className="primary"
            onClick={() => {
              setApiKey(key.trim())
              onClose()
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

function Inspect({ state, onClose }: { state: PersistedState; onClose: () => void }) {
  const [tab, setTab] = useState<'uxp' | 'ui'>('ui')
  const data = tab === 'uxp' ? state.uxp : state.ui
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" role="dialog" aria-label="Inspect" onClick={(e) => e.stopPropagation()}>
        <nav className="tabs">
          <button type="button" className={tab === 'ui' ? 'on' : ''} onClick={() => setTab('ui')}>
            UI schema
          </button>
          <button type="button" className={tab === 'uxp' ? 'on' : ''} onClick={() => setTab('uxp')}>
            UXP (profile)
          </button>
        </nav>
        <pre>{JSON.stringify(data, null, 2)}</pre>
        <div className="row end">
          <button type="button" className="ghost" onClick={() => navigator.clipboard.writeText(JSON.stringify(data, null, 2))}>
            Copy
          </button>
          <button type="button" className="primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
