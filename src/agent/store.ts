import type { UXP } from '../schema/uxp'
import type { UISchema } from '../schema/ui'
import type { ProviderId } from './provider'

export interface AuditEntry {
  at: number
  kind: 'generate-uxp' | 'generate-ui' | 'delta' | 'reset' | 'confirm' | 'tool' | 'reply' | 'blocked' | 'fallback'
  provider?: ProviderId
  ms?: number
  summary: string
}

export interface PersistedState {
  uxp: UXP
  baselineUI: UISchema
  ui: UISchema
  audit: AuditEntry[]
  memories: string[]
}

const KEY = 'agentos.state.v1'

export function loadState(): PersistedState | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as PersistedState) : null
  } catch {
    return null
  }
}

export function saveState(s: PersistedState) {
  localStorage.setItem(KEY, JSON.stringify(s))
}

export function clearState() {
  localStorage.removeItem(KEY)
}
