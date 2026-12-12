import { decide, type Plan, type ToolContext, type ToolResult, type ToolName, type Decision } from '../tools/types'
import { registry } from '../tools/browser'
import type { UXP } from '../schema/uxp'

export type Outcome =
  | { kind: 'reply'; text: string }
  | { kind: 'blocked'; text: string; tool: ToolName }
  | { kind: 'confirm'; text: string; tool: Exclude<ToolName, 'reply'>; args: Plan['args'] }
  | { kind: 'done'; text: string; tool: Exclude<ToolName, 'reply'>; result: ToolResult; decision: Decision }

export async function runTool(name: Exclude<ToolName, 'reply'>, args: Plan['args'], ctx: ToolContext): Promise<ToolResult> {
  const tool = registry[name]
  if (tool.tier === 3) return { ok: false, summary: 'Blocked by policy.' }
  try {
    return await tool.run(args as never, ctx)
  } catch (e) {
    return { ok: false, summary: `${name} failed: ${(e as Error).message}` }
  }
}

/** Policy gate + execution. Confirmation is surfaced to the UI, never bypassed here. */
export async function executePlan(plan: Plan, ctx: ToolContext, confirmLevel: UXP['agent']['confirmLevel']): Promise<Outcome> {
  if (plan.action === 'reply') return { kind: 'reply', text: plan.reply }
  const tool = registry[plan.action]
  const decision = decide(tool.tier, confirmLevel)
  if (decision === 'blocked') {
    return { kind: 'blocked', tool: plan.action, text: plan.reply || `I'm not allowed to ${tool.description.toLowerCase()}` }
  }
  if (decision === 'require_confirmation') {
    return { kind: 'confirm', tool: plan.action, args: plan.args, text: plan.reply || `I'd like to ${tool.description.toLowerCase()}` }
  }
  const result = await runTool(plan.action, plan.args, ctx)
  return { kind: 'done', tool: plan.action, result, decision, text: result.explanation ?? (plan.reply ? `${plan.reply} ${result.ok ? '' : result.summary}`.trim() : result.summary) }
}
