import { useEffect, useState } from 'react'
import type { Widget } from '../schema/ui'
import { FOCUS_EVENT } from '../tools/browser'

function initials(s: string) {
  return s
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export function WidgetView({ w, userName, onSuggest }: { w: Widget; userName: string; onSuggest: (s: string) => void }) {
  switch (w.type) {
    case 'launcher':
      return (
        <section className={`widget launcher ${w.style}`} aria-label={w.title}>
          <h3>{w.title}</h3>
          <ul>
            {w.apps.map((app) => (
              <li key={app}>
                <button type="button" onClick={() => onSuggest(`Open ${app}`)}>
                  <span className="app-icon" aria-hidden>
                    {initials(app)}
                  </span>
                  <span>{app}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )
    case 'clock':
      return <Clock w={w} userName={userName} />
    case 'focusTimer':
      return <FocusTimer minutes={w.defaultMinutes} />
    case 'notes':
      return (
        <section className="widget notes" aria-label={w.title}>
          <h3>{w.title}</h3>
          <textarea placeholder={w.placeholder} defaultValue={localStorage.getItem(`notes.${w.id}`) ?? ''} onChange={(e) => localStorage.setItem(`notes.${w.id}`, e.target.value)} />
        </section>
      )
    case 'tasks':
      return <Tasks id={w.id} title={w.title} seed={w.seed} />
    case 'feed':
      return (
        <section className="widget feed" aria-label={w.title}>
          <h3>{w.title}</h3>
          <ul>
            {(w.topics.length ? w.topics : ['general']).map((t) => (
              <li key={t}>
                <span className="tag">{t}</span> Nothing new yet. I will summarize when there is.
              </li>
            ))}
          </ul>
        </section>
      )
    case 'agentCard':
      return (
        <section className="widget agent-card" aria-label="Agent">
          <p className="agent-prompt">{w.prompt}</p>
          <div className="suggestions">
            {w.suggestions.map((s) => (
              <button key={s} type="button" onClick={() => onSuggest(s)}>
                {s}
              </button>
            ))}
          </div>
        </section>
      )
    case 'canvas':
      return (
        <section className="widget canvas" aria-label={w.title}>
          <h3>{w.title}</h3>
          <div className="canvas-area">Your work goes here.</div>
        </section>
      )
  }
}

function Clock({ w, userName }: { w: Extract<Widget, { type: 'clock' }>; userName: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(t)
  }, [])
  const h = now.getHours()
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return (
    <section className="widget clock" aria-label="Clock">
      {w.greeting && (
        <p className="greet">
          {greet}, {userName}.
        </p>
      )}
      <time className="time">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
      {w.showDate && <p className="date">{now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</p>}
    </section>
  )
}

function FocusTimer({ minutes }: { minutes: number }) {
  const [left, setLeft] = useState(minutes * 60)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    const on = (e: Event) => {
      setLeft(((e as CustomEvent<{ minutes: number }>).detail.minutes ?? minutes) * 60)
      setRunning(true)
    }
    window.addEventListener(FOCUS_EVENT, on)
    return () => window.removeEventListener(FOCUS_EVENT, on)
  }, [minutes])
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000)
    return () => clearInterval(t)
  }, [running])
  const mm = String(Math.floor(left / 60)).padStart(2, '0')
  const ss = String(left % 60).padStart(2, '0')
  return (
    <section className="widget timer" aria-label="Focus timer">
      <h3>Focus</h3>
      <div className="timer-face" aria-live="polite">
        {mm}:{ss}
      </div>
      <div className="row">
        <button type="button" onClick={() => setRunning(!running)}>
          {running ? 'Pause' : 'Start'}
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setRunning(false)
            setLeft(minutes * 60)
          }}
        >
          Reset
        </button>
      </div>
    </section>
  )
}

function Tasks({ id, title, seed }: { id: string; title: string; seed: string[] }) {
  const key = `tasks.${id}`
  const [items, setItems] = useState<{ t: string; done: boolean }[]>(() => {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : seed.map((t) => ({ t, done: false }))
  })
  const [draft, setDraft] = useState('')
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(items))
  }, [key, items])
  return (
    <section className="widget tasks" aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {items.map((it, i) => (
          <li key={i} className={it.done ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={it.done} onChange={() => setItems(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
              <span>{it.t}</span>
            </label>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          setItems([...items, { t: draft.trim(), done: false }])
          setDraft('')
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add…" aria-label="Add task" />
      </form>
    </section>
  )
}
