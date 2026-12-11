import { z } from 'zod'
import type { UXP } from '../schema/uxp'
import type { UISchema, DeltaResult } from '../schema/ui'

/**
 * Tool API v0.
 * The agent gets a finite, declared tool list. Each tool has a risk tier.
 * This interface is the seam that Phase 2 (ChromiumOS daemon) and Phase 3 (Android service)
 * reimplement; the agent, planner, and shell never change.
 */

/** Risk tiers from the feasibility doc §7. */
export type Tier = 0 | 1 | 2 | 3
export const TIER_LABEL: Record<Tier, string> = {
  0: 'cosmetic',
  1: 'read / open (auto, reversible)',
  2: 'write / send / settings (confirm)',
  3: 'credentials / policy / reset (blocked for agent)',
}

/** Mirrors Gemini Computer Use's safety_decision vocabulary. */
export type Decision = 'allowed' | 'require_confirmation' | 'blocked'

export function decide(tier: Tier, confirmLevel: UXP['agent']['confirmLevel']): Decision {
  if (tier === 3) return 'blocked'
  if (tier === 2) return 'require_confirmation'
  if (tier === 1) return confirmLevel === 'high' ? 'require_confirmation' : 'allowed'
  return 'allowed'
}

export interface ToolResult {
  ok: boolean
  summary: string
  /** Optional link the UI can render when the browser blocked a programmatic action (e.g. popup). */
  link?: { href: string; label: string }
  /** Set when the tool changed the shell. */
  ui?: UISchema
  explanation?: string
  uxpUpdates?: string[]
}

export interface ToolContext {
  uxp: UXP
  ui: UISchema
  applyDelta(instruction: string): Promise<DeltaResult>
  remember(fact: string): void
}

export interface ToolDef<A = Record<string, unknown>> {
  name: string
  description: string
  tier: Tier
  /** Human-readable param hint for the planner prompt. */
  params: string
  run(args: A, ctx: ToolContext): Promise<ToolResult>
}

/**
 * The planner's output. One action per user message in v0.
 * A single structured schema (not native function calling) so cloud, Nano, and heuristic
 * providers all produce the same thing.
 */
export const ToolName = z.enum(['adjust_shell', 'open_app', 'notify', 'start_focus', 'remember', 'pick_file', 'send_email', 'factory_reset', 'reply'])
export type ToolName = z.infer<typeof ToolName>

export const Plan = z.object({
  action: ToolName,
  args: z.object({
    instruction: z.string().optional().describe('adjust_shell: what to change about the shell'),
    name: z.string().optional().describe('open_app: app or site name'),
    title: z.string().optional().describe('notify: short title'),
    body: z.string().optional().describe('notify: message'),
    inSeconds: z.number().min(0).max(86400).optional().describe('notify: delay before showing'),
    minutes: z.number().min(1).max(180).optional().describe('start_focus: duration'),
    fact: z.string().optional().describe('remember: a durable fact about the user'),
    to: z.string().optional().describe('send_email: recipient'),
  }),
  reply: z.string().max(300).describe('What to say to the user, in the agent tone. For action=reply this is the whole answer.'),
})
export type Plan = z.infer<typeof Plan>
