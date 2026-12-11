import { z } from 'zod'

/**
 * UI Schema.
 * The agent never emits code. It emits an instance of this schema, and a
 * deterministic renderer draws it. Every reachable output is accessible and tested.
 */

const WidgetSize = z.enum(['s', 'm', 'l'])

export const Widget = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('launcher'),
    id: z.string(),
    size: WidgetSize,
    title: z.string(),
    apps: z.array(z.string()).max(12),
    style: z.enum(['icons', 'list']),
  }),
  z.object({
    type: z.literal('clock'),
    id: z.string(),
    size: WidgetSize,
    showDate: z.boolean(),
    greeting: z.boolean(),
  }),
  z.object({
    type: z.literal('focusTimer'),
    id: z.string(),
    size: WidgetSize,
    defaultMinutes: z.number().min(5).max(120),
  }),
  z.object({
    type: z.literal('notes'),
    id: z.string(),
    size: WidgetSize,
    title: z.string(),
    placeholder: z.string(),
  }),
  z.object({
    type: z.literal('tasks'),
    id: z.string(),
    size: WidgetSize,
    title: z.string(),
    seed: z.array(z.string()).max(6),
  }),
  z.object({
    type: z.literal('feed'),
    id: z.string(),
    size: WidgetSize,
    title: z.string(),
    topics: z.array(z.string()).max(6),
  }),
  z.object({
    type: z.literal('agentCard'),
    id: z.string(),
    size: WidgetSize,
    prompt: z.string().describe('Opening line the agent shows the user'),
    suggestions: z.array(z.string()).max(4),
  }),
  z.object({
    type: z.literal('canvas'),
    id: z.string(),
    size: WidgetSize,
    title: z.string(),
  }),
])
export type Widget = z.infer<typeof Widget>
export type WidgetType = Widget['type']

export const UISchema = z.object({
  version: z.literal(1),
  name: z.string().describe('Short name for this experience, e.g. "Calm Morning"'),
  rationale: z.string().max(300).describe('One or two sentences explaining why this layout fits the user'),
  theme: z.object({
    mode: z.enum(['light', 'dark']),
    accentHue: z.number().min(0).max(360),
    contrast: z.enum(['normal', 'high']),
    textScale: z.number().min(0.9).max(1.8),
    radius: z.enum(['sharp', 'soft', 'round']),
    motion: z.enum(['full', 'reduced']),
  }),
  density: z.enum(['sparse', 'comfortable', 'dense']),
  layout: z.object({
    kind: z.enum(['single', 'split', 'grid', 'sidebar']),
    agentPlacement: z.enum(['center', 'dock-right', 'dock-bottom', 'overlay']),
    columns: z.number().int().min(1).max(4),
  }),
  commandBar: z.object({
    enabled: z.boolean(),
    position: z.enum(['top', 'bottom']),
    placeholder: z.string(),
  }),
  notifications: z.enum(['immediate', 'batched', 'quiet']),
  agent: z.object({
    name: z.string(),
    tone: z.enum(['concise', 'warm', 'playful', 'formal']),
    confirmLevel: z.enum(['low', 'medium', 'high']),
    voiceFirst: z.boolean(),
    narrateActions: z.boolean(),
  }),
  widgets: z.array(Widget).min(1).max(8),
})
export type UISchema = z.infer<typeof UISchema>

/** Result of applying a natural-language delta to an existing UI schema. */
export const DeltaResult = z.object({
  ui: UISchema,
  explanation: z.string().max(200).describe('Plain-language summary of what changed'),
  uxpUpdates: z
    .array(z.string())
    .max(4)
    .describe('Durable preference changes worth remembering, as short sentences'),
})
export type DeltaResult = z.infer<typeof DeltaResult>

export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { target: 'draft-7', io: 'output' }) as Record<string, unknown>
  delete raw.$schema
  return normalize(raw) as Record<string, unknown>
}

/** Gemini's responseJsonSchema accepts a JSON Schema subset: anyOf but not oneOf, enum but not const. */
function normalize(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalize)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'oneOf') out.anyOf = normalize(v)
    else if (k === 'const') out.enum = [v]
    else if (k === 'maximum' && v === Number.MAX_SAFE_INTEGER) continue
    else out[k] = normalize(v)
  }
  return out
}
