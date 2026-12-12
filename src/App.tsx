import { useEffect, useRef, useState } from 'react'
import type { InterviewAnswers, UXP } from './schema/uxp'
import type { UISchema } from './schema/ui'
import { Router, detectProviders, getApiKey, setApiKey, type ProviderStatus, type ProviderId } from './agent/provider'
import { loadState, saveState, clearState, type PersistedState, type AuditEntry } from './agent/store'
import { Wizard } from './wizard/Wizard'
import { Shell } from './shell/Shell'
import { AgentPanel, type ChatMessage } from './shell/AgentPanel'
import { executePlan, runTool } from './agent/runtime'
import type { ToolContext, ToolResult } from './tools/types'
import { Toasts } from './shell/Toasts'

type Phase = { kind: 'boot' } | { kind: 'wizard' } | { kind: 'generating'; log: string[] } | { kind: 'shell' }
type Failure = { id: ProviderId; message: string }

function failureText(e: unknown): string {
  return ((e as Error)?.message || String(e)).slice(0, 300)
}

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
  // Tools and confirmations run across awaits; read the latest committed state, not a stale closure.
  const stateRef = useRef<PersistedState | null>(null)
  stateRef.current = state
  const confirmingRef = useRef(false)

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
    stateRef.current = next
    setState(next)
    saveState(next)
  }
  const audit = (s: PersistedState, e: Omit<AuditEntry, 'at'>): PersistedState => ({ ...s, audit: [...s.audit, { at: Date.now(), ...e }].slice(-200) })
  // Fallbacks are otherwise silent; keep the reason where the user can read it later (Activity tab).
  const auditFailures = (s: PersistedState, failures: Failure[]): PersistedState =>
    failures.reduce((acc, f) => audit(acc, { kind: 'fallback', summary: `${f.id} failed, used fallback: ${f.message}` }), s)

  async function build(answers: InterviewAnswers) {
    const router = new Router(status)
    const log: string[] = []
    const push = (l: string) => {
      log.push(l)
      setPhase({ kind: 'generating', log: [...log] })
    }
    const failures: Failure[] = []
    const onErr = (id: ProviderId, e: unknown) => {
      const message = failureText(e)
      failures.push({ id, message })
      push(`  ${id} failed: ${message.slice(0, 120)} → falling back`)
    }

    push('Interpreting your answers into a profile…')
    const uxpT = await router.generateUXP(answers, onErr)
    push(`  profile ready via ${uxpT.provider} (${uxpT.ms} ms)`)
    push('Composing your experience…')
    const uiT = await router.generateUI(uxpT.value, onErr)
    push(`  "${uiT.value.name}" via ${uiT.provider} (${uiT.ms} ms)`)

    let s: PersistedState = { uxp: uxpT.value, baselineUI: uiT.value, ui: uiT.value, audit: [], memories: [] }
    s = auditFailures(s, failures)
    s = audit(s, { kind: 'generate-uxp', provider: uxpT.provider, ms: uxpT.ms, summary: 'Built your profile from the interview' })
    s = audit(s, { kind: 'generate-ui', provider: uiT.provider, ms: uiT.ms, summary: `Composed "${uiT.value.name}"` })
    commit(s)
    setMessages([{ role: 'agent', text: greeting(uiT.value, uxpT.value) }])
    setHistory([])
    await new Promise((r) => setTimeout(r, 500))
    setPhase({ kind: 'shell' })
  }

  function toolContext(s: PersistedState, router: Router, onErr?: (id: ProviderId, e: unknown) => void): ToolContext {
    return {
      uxp: s.uxp,
      ui: s.ui,
      applyDelta: async (instruction) => (await router.applyDelta(s.uxp, s.ui, instruction, onErr)).value,
      remember: (fact) => commit({ ...stateRef.current!, memories: [...new Set([...stateRef.current!.memories, fact])] }),
    }
  }

  /** Apply a finished tool result to state + chat. UI changes from adjust_shell still honor confirmLevel=high. */
  function applyResult(s: PersistedState, tool: string, result: ToolResult, text: string, provider?: ProviderId, ms?: number) {
    const cur = stateRef.current ?? s
    const uiChanged = !!result.ui && JSON.stringify(result.ui) !== JSON.stringify(cur.ui)
    if (uiChanged && tool === 'adjust_shell' && cur.ui.agent.confirmLevel === 'high') {
      setMessages((m) => [...m, { role: 'agent', text, pending: { kind: 'ui', ui: result.ui!, explanation: text } }])
      commit(audit(cur, { kind: 'delta', provider, ms, summary: `Proposed: ${text}` }))
      return
    }
    if (uiChanged) setHistory((h) => [...h, cur.ui])
    let next: PersistedState = { ...cur, ui: result.ui ?? cur.ui, memories: [...new Set([...cur.memories, ...(result.uxpUpdates ?? [])])] }
    next = audit(next, { kind: 'tool', provider, ms, summary: `${tool}: ${result.summary}` })
    commit(next)
    setMessages((m) => [...m, { role: 'agent', text, link: result.link }])
  }

  async function send(text: string) {
    if (!state || busy) return
    setMessages((m) => [...m, { role: 'user', text }])
    setBusy(true)
    try {
      const router = new Router(status)
      const failures: Failure[] = []
      const onErr = (id: ProviderId, e: unknown) => {
        failures.push({ id, message: failureText(e) })
      }
      const planned = await router.plan(state.uxp, state.ui, text, state.memories, onErr)
      const outcome = await executePlan(planned.value, toolContext(state, router, onErr), state.ui.agent.confirmLevel)
      switch (outcome.kind) {
        case 'reply':
          commit(audit(state, { kind: 'reply', provider: planned.provider, ms: planned.ms, summary: 'Replied' }))
          setMessages((m) => [...m, { role: 'agent', text: outcome.text }])
          break
        case 'blocked':
          commit(audit(state, { kind: 'blocked', provider: planned.provider, ms: planned.ms, summary: `Blocked by policy: ${outcome.tool} (tier 3)` }))
          setMessages((m) => [...m, { role: 'agent', text: outcome.text, badge: 'blocked' }])
          break
        case 'confirm':
          commit(audit(state, { kind: 'tool', provider: planned.provider, ms: planned.ms, summary: `Asked before ${outcome.tool}` }))
          setMessages((m) => [...m, { role: 'agent', text: outcome.text, pending: { kind: 'tool', tool: outcome.tool, args: outcome.args } }])
          break
        case 'done':
          applyResult(state, outcome.tool, outcome.result, outcome.text, planned.provider, planned.ms)
          break
      }
      if (failures.length) commit(auditFailures(stateRef.current!, failures))
    } catch (e) {
      setMessages((m) => [...m, { role: 'agent', text: `Something went wrong: ${(e as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  async function confirm(index: number, accept: boolean) {
    const s = stateRef.current
    if (!s || busy || confirmingRef.current) return
    const pending = messages[index]?.pending
    if (!pending) return
    confirmingRef.current = true
    const nextMsgs = messages.map((m, i) => (i === index ? { ...m, pending: undefined } : m))
    setMessages(nextMsgs)
    if (!accept) {
      commit(audit(s, { kind: 'confirm', summary: 'Declined a proposed action' }))
      setMessages((m) => [...m, { role: 'agent', text: 'Okay, left it as it was.' }])
      confirmingRef.current = false
      return
    }
    if (pending.kind === 'ui') {
      setHistory((h) => [...h, s.ui])
      commit(audit({ ...s, ui: pending.ui }, { kind: 'confirm', summary: `Confirmed: ${pending.explanation}` }))
      setMessages((m) => [...m, { role: 'agent', text: 'Done.' }])
      confirmingRef.current = false
      return
    }
    setBusy(true)
    try {
      const router = new Router(status)
      const result = await runTool(pending.tool, pending.args, toolContext(s, router))
      commit(audit(stateRef.current!, { kind: 'confirm', summary: `Confirmed ${pending.tool}` }))
      applyResult(stateRef.current!, pending.tool, result, result.summary)
    } finally {
      confirmingRef.current = false
      setBusy(false)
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
      <Toasts />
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
          <span>Gemini API key (stored in this browser's local storage)</span>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" autoComplete="off" />
        </label>
        <p className="muted">A key in this browser is accessible to scripts on this site and browser extensions. Use only on a trusted device; do not use a production key. No key? The deterministic fallback still works.</p>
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
