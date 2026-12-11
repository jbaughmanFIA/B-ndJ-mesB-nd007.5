import { useEffect, useState } from 'react'

interface Toast {
  id: number
  title: string
  body: string
}

/** In-app fallback for notifications when the system Notification permission is not granted. */
export function Toasts() {
  const [items, setItems] = useState<Toast[]>([])
  useEffect(() => {
    const on = (e: Event) => {
      const { title, body } = (e as CustomEvent<{ title: string; body: string }>).detail
      const id = Date.now()
      setItems((t) => [...t, { id, title, body }])
      setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), 8000)
    }
    window.addEventListener('agentos:toast', on)
    return () => window.removeEventListener('agentos:toast', on)
  }, [])
  if (!items.length) return null
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast">
          <strong>{t.title}</strong>
          {t.body && <span>{t.body}</span>}
        </div>
      ))}
    </div>
  )
}
