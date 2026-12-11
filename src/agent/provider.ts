import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { UXP, type InterviewAnswers } from '../schema/uxp'
import { UISchema, DeltaResult, toJsonSchema } from '../schema/ui'
import { answersToUXP, uxpToUI, applyDeltaHeuristic, planHeuristic } from './heuristic'
import { Plan } from '../tools/types'
import { toolCatalog } from '../tools/browser'

export type ProviderId = 'gemini-cloud' | 'gemini-nano' | 'heuristic'

export interface ProviderStatus {
  cloud: 'ready' | 'no-key'
  nano: 'ready' | 'downloadable' | 'unavailable' | 'unsupported'
}

export interface AgentProvider {
  generateUXP(answers: InterviewAnswers): Promise<UXP>
  generateUI(uxp: UXP): Promise<UISchema>
  applyDelta(uxp: UXP, ui: UISchema, instruction: string): Promise<DeltaResult>
  plan(uxp: UXP, ui: UISchema, text: string, memories: string[]): Promise<Plan>
}

export interface Traced<T> {
  value: T
  provider: ProviderId
  ms: number
}

const CLOUD_MODEL = (import.meta.env.VITE_GEMINI_MODEL as string | undefined) || 'gemini-flash-latest'
const KEY_STORAGE = 'agentos.geminiKey'

export function getApiKey(): string {
  return localStorage.getItem(KEY_STORAGE) || (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || ''
}
export function setApiKey(key: string) {
  if (key) localStorage.setItem(KEY_STORAGE, key)
  else localStorage.removeItem(KEY_STORAGE)
}

// ---------- Prompts ----------

const UXP_SYSTEM = `You are the setup agent for an agent-first operating system.
You interpret a user's setup interview into a User Experience Profile (UXP).
Infer archetype weights from what they say, not just the chips they clicked.
Archetypes are not exclusive; a person can be 0.7 power and 0.5 creator.
Keep userName to their first name only. Keep notes to what the agent should durably remember.
Pick accentHue to suit the mood and purpose they describe.`

const UI_SYSTEM = `You compose a personal operating system shell for one specific person, from their UXP.
You output ONLY an instance of the UI schema. You never output code.
Rules:
- The layout must follow from the profile. Focus people get one surface; power users get a command bar and a grid; accessible users get large targets and narrateActions=true.
- 2 to 6 widgets. Exactly one agentCard. Do not include widgets the person has no use for.
- Give the experience a short evocative name and a one-sentence rationale written to the user in second person.
- Use the person's favorite apps in launchers. Use their name in the agentCard prompt.
- Respect visual preferences exactly (mode, contrast, textScale, motion, accentHue). If mode is 'auto', choose 'light'.
- Suggestions in agentCard should be things this agent could plausibly do for this person.`

const DELTA_SYSTEM = `You are the resident agent of a personal operating system. The user is asking you to adjust their shell.
Return the full updated UI schema (not a patch), a short explanation in your configured tone, and any durable preference changes worth remembering.
Make the smallest change that satisfies the request. Keep ids stable for widgets that remain. Never output code.
If agent.confirmLevel is 'high', phrase the explanation as a proposal awaiting the user's approval, not as something already done.`

const PLAN_SYSTEM = `You are the resident agent of a personal operating system. Decide what to do about the user's message.
Pick exactly one action from the tool catalog, or 'reply' if no tool is needed (questions, chit-chat, things you cannot do).
Tool catalog:
${toolCatalog()}

Rules:
- Requests about look, layout, density, theme, text size, or widgets → adjust_shell with the instruction.
- "Open X", "launch X", "go to X" → open_app.
- "Remind me…", "in N minutes…", "tell me when…" → notify with inSeconds.
- "Focus", "pomodoro", "timer for N minutes" → start_focus.
- "Remember that…", "I prefer…", "never…" (durable preferences) → remember.
- Tier 3 tools are blocked by policy; if asked, choose that action anyway and let policy explain, with a reply that says you cannot do it.
- 'reply' must be short and in the agent's configured tone. Never claim to have done something you did not choose a tool for.`

function planPrompt(uxp: UXP, ui: UISchema, text: string, memories: string[]) {
  return `Agent: ${JSON.stringify(ui.agent)}\nUser: ${uxp.userName}; goals ${uxp.primaryGoals.join(', ')}; favorite apps ${uxp.favoriteApps.join(', ') || 'none'}; notes: ${uxp.notes || 'none'}\nMemories: ${memories.join(' | ') || 'none'}\nCurrent widgets: ${ui.widgets.map((w) => w.type).join(', ')}\n\nUser message: "${text}"`
}

function uxpPrompt(a: InterviewAnswers) {
  return `Interview answers (JSON):\n${JSON.stringify(a, null, 2)}`
}
function uiPrompt(uxp: UXP) {
  return `UXP (JSON):\n${JSON.stringify(uxp, null, 2)}`
}
function deltaPrompt(uxp: UXP, ui: UISchema, instruction: string) {
  return `UXP:\n${JSON.stringify(uxp)}\n\nCurrent UI schema:\n${JSON.stringify(ui)}\n\nUser request: "${instruction}"`
}

// ---------- Gemini cloud ----------

export class GeminiCloudProvider implements AgentProvider {
  private ai: GoogleGenAI
  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey })
  }
  private async structured<T>(system: string, prompt: string, schema: z.ZodType<T>): Promise<T> {
    const res = await this.ai.models.generateContent({
      model: CLOUD_MODEL,
      contents: prompt,
      config: {
        systemInstruction: system,
        responseMimeType: 'application/json',
        responseJsonSchema: toJsonSchema(schema),
        temperature: 0.7,
      },
    })
    const text = res.text ?? ''
    return schema.parse(JSON.parse(text))
  }
  generateUXP(a: InterviewAnswers) {
    return this.structured(UXP_SYSTEM, uxpPrompt(a), UXP)
  }
  generateUI(uxp: UXP) {
    return this.structured(UI_SYSTEM, uiPrompt(uxp), UISchema)
  }
  applyDelta(uxp: UXP, ui: UISchema, instruction: string) {
    return this.structured(DELTA_SYSTEM, deltaPrompt(uxp, ui, instruction), DeltaResult)
  }
  plan(uxp: UXP, ui: UISchema, text: string, memories: string[]) {
    return this.structured(PLAN_SYSTEM, planPrompt(uxp, ui, text, memories), Plan)
  }
}

// ---------- Chrome Prompt API (Gemini Nano, on-device) ----------

interface LanguageModelSession {
  prompt(input: string, opts?: { responseConstraint?: object }): Promise<string>
  destroy(): void
}
interface LanguageModelStatic {
  availability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>
  create(opts?: {
    initialPrompts?: { role: 'system' | 'user' | 'assistant'; content: string }[]
    expectedOutputs?: { type: 'text'; languages: string[] }[]
  }): Promise<LanguageModelSession>
}
declare global {
  interface Window {
    LanguageModel?: LanguageModelStatic
  }
}

export async function nanoAvailability(): Promise<ProviderStatus['nano']> {
  if (!window.LanguageModel) return 'unsupported'
  try {
    const a = await window.LanguageModel.availability()
    if (a === 'available') return 'ready'
    if (a === 'downloadable' || a === 'downloading') return 'downloadable'
    return 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export class GeminiNanoProvider implements AgentProvider {
  private async structured<T>(system: string, prompt: string, schema: z.ZodType<T>): Promise<T> {
    const lm = window.LanguageModel
    if (!lm) throw new Error('Prompt API not available')
    const session = await lm.create({
      initialPrompts: [{ role: 'system', content: system }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    })
    try {
      const text = await session.prompt(prompt, { responseConstraint: toJsonSchema(schema) })
      return schema.parse(JSON.parse(text))
    } finally {
      session.destroy()
    }
  }
  generateUXP(a: InterviewAnswers) {
    return this.structured(UXP_SYSTEM, uxpPrompt(a), UXP)
  }
  generateUI(uxp: UXP) {
    return this.structured(UI_SYSTEM, uiPrompt(uxp), UISchema)
  }
  applyDelta(uxp: UXP, ui: UISchema, instruction: string) {
    return this.structured(DELTA_SYSTEM, deltaPrompt(uxp, ui, instruction), DeltaResult)
  }
  plan(uxp: UXP, ui: UISchema, text: string, memories: string[]) {
    return this.structured(PLAN_SYSTEM, planPrompt(uxp, ui, text, memories), Plan)
  }
}

// ---------- Heuristic ----------

export class HeuristicProvider implements AgentProvider {
  async generateUXP(a: InterviewAnswers) {
    return answersToUXP(a)
  }
  async generateUI(uxp: UXP) {
    return uxpToUI(uxp)
  }
  async applyDelta(_uxp: UXP, ui: UISchema, instruction: string) {
    return applyDeltaHeuristic(ui, instruction)
  }
  async plan(_uxp: UXP, ui: UISchema, text: string) {
    return planHeuristic(ui, text)
  }
}

// ---------- Router ----------

/**
 * Hybrid routing per the feasibility doc:
 * - Generation (interview → UXP → UI) prefers cloud; falls back to Nano, then heuristic.
 * - Deltas prefer on-device Nano for latency/privacy; fall back to cloud, then heuristic.
 * - privacy='local-first' never calls the cloud.
 */
export class Router {
  private status: ProviderStatus
  constructor(status: ProviderStatus) {
    this.status = status
  }

  private order(kind: 'generate' | 'delta', privacy: UXP['privacy'] | undefined): ProviderId[] {
    const cloud: ProviderId[] = this.status.cloud === 'ready' && privacy !== 'local-first' ? ['gemini-cloud'] : []
    const nano: ProviderId[] = this.status.nano === 'ready' ? ['gemini-nano'] : []
    return kind === 'generate' ? [...cloud, ...nano, 'heuristic'] : [...nano, ...cloud, 'heuristic']
  }

  private make(id: ProviderId): AgentProvider {
    if (id === 'gemini-cloud') return new GeminiCloudProvider(getApiKey())
    if (id === 'gemini-nano') return new GeminiNanoProvider()
    return new HeuristicProvider()
  }

  private async run<T>(ids: ProviderId[], fn: (p: AgentProvider) => Promise<T>, onError?: (id: ProviderId, e: unknown) => void): Promise<Traced<T>> {
    let lastErr: unknown
    for (const id of ids) {
      const t0 = performance.now()
      try {
        const value = await fn(this.make(id))
        return { value, provider: id, ms: Math.round(performance.now() - t0) }
      } catch (e) {
        lastErr = e
        onError?.(id, e)
      }
    }
    throw lastErr
  }

  generateUXP(a: InterviewAnswers, onError?: (id: ProviderId, e: unknown) => void) {
    return this.run(this.order('generate', a.privacy), (p) => p.generateUXP(a), onError)
  }
  generateUI(uxp: UXP, onError?: (id: ProviderId, e: unknown) => void) {
    return this.run(this.order('generate', uxp.privacy), (p) => p.generateUI(uxp), onError)
  }
  applyDelta(uxp: UXP, ui: UISchema, instruction: string, onError?: (id: ProviderId, e: unknown) => void) {
    return this.run(this.order('delta', uxp.privacy), (p) => p.applyDelta(uxp, ui, instruction), onError)
  }
  plan(uxp: UXP, ui: UISchema, text: string, memories: string[], onError?: (id: ProviderId, e: unknown) => void) {
    return this.run(this.order('delta', uxp.privacy), (p) => p.plan(uxp, ui, text, memories), onError)
  }
}

export async function detectProviders(): Promise<ProviderStatus> {
  return { cloud: getApiKey() ? 'ready' : 'no-key', nano: await nanoAvailability() }
}
