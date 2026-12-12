import { useState } from 'react'
import type { InterviewAnswers } from '../schema/uxp'
import { emptyAnswers } from '../schema/uxp'
import { personas } from './personas'
import type { ProviderStatus } from '../agent/provider'

interface Props {
  status: ProviderStatus
  onComplete: (answers: InterviewAnswers) => void
  onOpenSettings: () => void
}

const PURPOSES = ['work', 'school', 'creative', 'family', 'browsing', 'gaming']
const WORK_STYLES = ['one thing at a time', 'many windows', 'keyboard shortcuts', 'I talk to my devices', 'touch']

function Chips({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="chips" role="group">
      {options.map((o) => {
        const on = value.includes(o)
        return (
          <button key={o} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}>
            {o}
          </button>
        )
      })}
    </div>
  )
}

function Radio<T extends string>({ name, options, value, onChange }: { name: string; options: { v: T; label: string; hint?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="radios" role="radiogroup">
      {options.map((o) => (
        <label key={o.v} className={`radio ${value === o.v ? 'on' : ''}`}>
          <input type="radio" name={name} checked={value === o.v} onChange={() => onChange(o.v)} />
          <span className="radio-label">{o.label}</span>
          {o.hint && <span className="radio-hint">{o.hint}</span>}
        </label>
      ))}
    </div>
  )
}

export function Wizard({ status, onComplete, onOpenSettings }: Props) {
  const [step, setStep] = useState(0)
  const [a, setA] = useState<InterviewAnswers>(emptyAnswers)
  const set = <K extends keyof InterviewAnswers>(k: K, v: InterviewAnswers[K]) => setA((p) => ({ ...p, [k]: v }))

  const steps: { title: string; sub: string; body: React.ReactNode; valid?: boolean }[] = [
    {
      title: "Hi. I'm the agent that will run this device.",
      sub: 'Before anything appears on screen, I want to understand you. Who are you and what will this machine mostly be for?',
      body: (
        <>
          <textarea autoFocus rows={3} value={a.nameAndPurpose} onChange={(e) => set('nameAndPurpose', e.target.value)} placeholder="e.g. Sam. Mostly school work and some drawing." />
          <Chips options={PURPOSES} value={a.purposeChips} onChange={(v) => set('purposeChips', v)} />
        </>
      ),
      valid: a.nameAndPurpose.trim().length > 1,
    },
    {
      title: 'How do you like to work?',
      sub: 'There is no wrong answer. This decides whether you get one calm surface or a dense command deck.',
      body: (
        <>
          <Chips options={WORK_STYLES} value={a.workStyleChips} onChange={(v) => set('workStyleChips', v)} />
          <textarea rows={2} value={a.workStyleText} onChange={(e) => set('workStyleText', e.target.value)} placeholder="Anything else about your style…" />
        </>
      ),
    },
    {
      title: 'Visual comfort.',
      sub: 'I will match these exactly. You can change them later by just asking me.',
      body: (
        <>
          <label className="field">
            <span>Text size — {Math.round(a.textScale * 100)}%</span>
            <input type="range" min={0.9} max={1.8} step={0.05} value={a.textScale} onChange={(e) => set('textScale', +e.target.value)} />
          </label>
          <div className="preview" style={{ fontSize: `${a.textScale}rem` }}>
            The quick brown fox jumps over the lazy dog.
          </div>
          <Radio name="mode" value={a.mode} onChange={(v) => set('mode', v)} options={[{ v: 'light', label: 'Light' }, { v: 'dark', label: 'Dark' }, { v: 'auto', label: 'Match system' }]} />
          <label className="check">
            <input type="checkbox" checked={a.highContrast} onChange={(e) => set('highContrast', e.target.checked)} /> High contrast
          </label>
          <label className="check">
            <input type="checkbox" checked={a.reducedMotion} onChange={(e) => set('reducedMotion', e.target.checked)} /> Reduce motion
          </label>
        </>
      ),
    },
    {
      title: 'Interruptions.',
      sub: 'How should I handle notifications and things that want your attention?',
      body: (
        <Radio
          name="notif"
          value={a.notifications}
          onChange={(v) => set('notifications', v)}
          options={[
            { v: 'immediate', label: 'Right away', hint: 'Show me everything as it happens' },
            { v: 'batched', label: 'Batched', hint: 'Collect them and show me a few times a day' },
            { v: 'quiet', label: 'Quiet', hint: 'Only if it is urgent. I will come to you.' },
          ]}
        />
      ),
    },
    {
      title: 'How should I behave?',
      sub: 'Give me a name, a tone, and tell me how often to check before I act.',
      body: (
        <>
          <label className="field">
            <span>Call me</span>
            <input value={a.agentName} onChange={(e) => set('agentName', e.target.value)} placeholder="e.g. Sol" />
          </label>
          <Radio name="tone" value={a.tone} onChange={(v) => set('tone', v)} options={[{ v: 'concise', label: 'Concise' }, { v: 'warm', label: 'Warm' }, { v: 'playful', label: 'Playful' }, { v: 'formal', label: 'Formal' }]} />
          <Radio
            name="confirm"
            value={a.confirmLevel}
            onChange={(v) => set('confirmLevel', v)}
            options={[
              { v: 'low', label: 'Just do it', hint: 'Ask only for destructive or paid actions' },
              { v: 'medium', label: 'Check on big things', hint: 'Confirm sends, deletes, settings' },
              { v: 'high', label: 'Always confirm', hint: 'Narrate and confirm every action' },
            ]}
          />
        </>
      ),
    },
    {
      title: 'Where should your data live?',
      sub: `On-device model: ${status.nano === 'ready' ? 'available' : status.nano}. Cloud model: ${status.cloud === 'ready' ? 'key set' : 'no key'}.`,
      body: (
        <Radio
          name="privacy"
          value={a.privacy}
          onChange={(v) => set('privacy', v)}
          options={[
            { v: 'local-first', label: 'Local first', hint: 'Never send my context to the cloud. Use the on-device model only.' },
            { v: 'balanced', label: 'Balanced', hint: 'Local when possible, cloud for heavy reasoning with minimal context.' },
            { v: 'cloud-ok', label: 'Cloud is fine', hint: 'Use the best model for the job.' },
          ]}
        />
      ),
    },
    {
      title: 'Apps and sites you live in.',
      sub: 'Comma-separated. I will put these within reach. Anything else I should remember?',
      body: (
        <>
          <input value={a.apps} onChange={(e) => set('apps', e.target.value)} placeholder="Docs, Gmail, Figma, YouTube…" />
          <textarea rows={3} value={a.anythingElse} onChange={(e) => set('anythingElse', e.target.value)} placeholder="e.g. Never interrupt before 11am. I am left-handed." />
        </>
      ),
    },
  ]

  const cur = steps[step]
  const last = step === steps.length - 1

  return (
    <div className="wizard">
      <div className="wizard-card">
        <div className="wizard-progress" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((_, i) => (
            <span key={i} className={i <= step ? 'on' : ''} />
          ))}
        </div>
        <h1>{cur.title}</h1>
        <p className="sub">{cur.sub}</p>
        <div className="wizard-body">{cur.body}</div>
        <div className="wizard-nav">
          <button type="button" className="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
            Back
          </button>
          {last ? (
            <button type="button" className="primary" onClick={() => onComplete(a)}>
              Build my experience
            </button>
          ) : (
            <button type="button" className="primary" disabled={cur.valid === false} onClick={() => setStep(step + 1)}>
              Next
            </button>
          )}
        </div>
        <p className="wizard-models">
          Gemini cloud: {status.cloud === 'ready' ? 'key saved' : 'no key'} ·{' '}
          <button type="button" className="link" onClick={onOpenSettings}>
            Configure models…
          </button>
        </p>
      </div>
      <aside className="personas">
        <h2>Try a persona</h2>
        <p>Skip the interview with one of three deliberately different people.</p>
        {personas.map((p) => (
          <button key={p.label} type="button" onClick={() => onComplete(p.answers)}>
            <strong>{p.label}</strong>
            <span>{p.blurb}</span>
          </button>
        ))}
      </aside>
    </div>
  )
}
