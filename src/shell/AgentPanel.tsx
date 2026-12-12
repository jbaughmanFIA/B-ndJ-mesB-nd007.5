import { useEffect, useRef, useState } from 'react'
import type { UISchema } from '../schema/ui'
import type { AuditEntry } from '../agent/store'
import type { Plan, ToolName } from '../tools/types'
import { registry } from '../tools/browser'

export type Pending = { kind: 'ui'; ui: UISchema; explanation: string } | { kind: 'tool'; tool: Exclude<ToolName, 'reply'>; args: Plan['args'] }

export interface ChatMessage {
  role: 'user' | 'agent'
  text: string
  pending?: Pending
  link?: { href: string; label: string }
  badge?: 'blocked'
}

interface Props {
  ui: UISchema
  messages: ChatMessage[]
  busy: boolean
  audit: AuditEntry[]
  memories: string[]
  canUndo: boolean
  onSend: (text: string) => void
  onConfirm: (index: number, accept: boolean) => void
  onUndo: () => void
  onReset: () => void
  onStartOver: () => void
  onOpenSettings: () => void
  onInspect: () => void
}

export function AgentPanel({ ui, messages, busy, audit, memories, canUndo, onSend, onConfirm, onUndo, onReset, onStartOver, onOpenSettings, onInspect }: Props) {
  const [draft, setDraft] = useState('')
  const [tab, setTab] = useState<'chat' | 'activity'>('chat')
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: ui.theme.motion === 'reduced' ? 'auto' : 'smooth' })
  }, [messages, ui.theme.motion])

  return (
    <aside className="agent-panel" aria-label={`${ui.agent.name} panel`}>
      <header>
        <div className="avatar" aria-hidden>
          {ui.agent.name[0]}
        </div>
        <div>
          <strong>{ui.agent.name}</strong>
          <small>
            {ui.agent.tone} · confirm: {ui.agent.confirmLevel}
            {ui.agent.voiceFirst ? ' · voice' : ''}
          </small>
        </div>
        <nav className="tabs">
          <button type="button" className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}>
            Chat
          </button>
          <button type="button" className={tab === 'activity' ? 'on' : ''} onClick={() => setTab('activity')}>
            Activity
          </button>
        </nav>
      </header>

      {tab === 'chat' ? (
        <>
          <div className="messages" role="log" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                {m.badge === 'blocked' && <span className="badge">blocked by policy · tier 3</span>}
                <p>{m.text}</p>
                {m.link && (
                  <a className="msg-link" href={m.link.href} target="_blank" rel="noopener noreferrer">
                    {m.link.label} ↗
                  </a>
                )}
                {m.pending && (
                  <div className="confirm">
                    <span>{m.pending.kind === 'tool' ? `${registry[m.pending.tool].name} · tier ${registry[m.pending.tool].tier} — go ahead?` : 'Apply this change?'}</span>
                    {m.pending.kind === 'tool' && (
                      <dl>
                        {Object.entries(m.pending.args).filter(([, value]) => value !== undefined).map(([key, value]) => (
                          <div key={key}><dt>{key}</dt><dd>{String(value) || '(empty)'}</dd></div>
                        ))}
                      </dl>
                    )}
                    <button type="button" className="primary" disabled={busy} onClick={() => onConfirm(i, true)}>
                      Yes
                    </button>
                    <button type="button" className="ghost" disabled={busy} onClick={() => onConfirm(i, false)}>
                      No
                    </button>
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="msg agent thinking">…</div>}
            <div ref={endRef} />
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              if (!draft.trim() || busy) return
              onSend(draft.trim())
              setDraft('')
            }}
          >
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Tell ${ui.agent.name} what to change…`} aria-label="Message agent" disabled={busy} />
            <button type="submit" className="primary" disabled={busy}>
              Send
            </button>
          </form>
          <div className="quick">
            {['Make it calmer', 'Open Gmail', 'Remind me to stretch in 1 minute', 'Start a 25 minute focus block', 'Remember that I hate popups', 'Factory reset'].map((q) => (
              <button key={q} type="button" onClick={() => onSend(q)} disabled={busy}>
                {q}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="activity">
          <h4>What I remember</h4>
          {memories.length ? (
            <ul>
              {memories.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing yet beyond your setup profile.</p>
          )}
          <h4>What I did</h4>
          <ul className="audit">
            {[...audit].reverse().map((e, i) => (
              <li key={i}>
                <time>{new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                <span>{e.summary}</span>
                {e.provider && (
                  <small>
                    {e.provider}
                    {e.ms != null ? ` · ${e.ms}ms` : ''}
                  </small>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer>
        <button type="button" className="ghost" onClick={onUndo} disabled={!canUndo}>
          Undo
        </button>
        <button type="button" className="ghost" onClick={onReset}>
          Reset to baseline
        </button>
        <button type="button" className="ghost" onClick={onInspect}>
          Inspect
        </button>
        <button type="button" className="ghost" onClick={onOpenSettings}>
          Models
        </button>
        <button type="button" className="ghost danger" onClick={onStartOver}>
          Start over
        </button>
      </footer>
    </aside>
  )
}
