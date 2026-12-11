import { z } from 'zod'

/**
 * User Experience Profile (UXP).
 * Produced by the setup interview. Portable, user-owned, platform-agnostic.
 * The UI schema is derived from this; this is the source of truth.
 */

export const ArchetypeWeights = z.object({
  focus: z.number().min(0).max(1).describe('Prefers one task at a time, minimal surface'),
  power: z.number().min(0).max(1).describe('Keyboard-first, dense, many panes'),
  accessible: z.number().min(0).max(1).describe('Large targets, high contrast, narrated actions'),
  kid: z.number().min(0).max(1).describe('Curated, playful, policy-enforced'),
  creator: z.number().min(0).max(1).describe('Canvas-first, asset and export heavy'),
})
export type ArchetypeWeights = z.infer<typeof ArchetypeWeights>

export const UXP = z.object({
  userName: z.string().min(1).max(40),
  primaryGoals: z.array(z.string()).min(1).max(6).describe('What the device is mostly for'),
  archetypes: ArchetypeWeights,
  density: z.enum(['sparse', 'comfortable', 'dense']),
  modality: z.object({
    voice: z.number().min(0).max(1),
    text: z.number().min(0).max(1),
    keyboard: z.number().min(0).max(1),
    touch: z.number().min(0).max(1),
  }),
  visual: z.object({
    mode: z.enum(['light', 'dark', 'auto']),
    contrast: z.enum(['normal', 'high']),
    textScale: z.number().min(0.9).max(1.8),
    motion: z.enum(['full', 'reduced']),
    accentHue: z.number().min(0).max(360).describe('Hue in degrees for the accent color'),
  }),
  notifications: z.enum(['immediate', 'batched', 'quiet']),
  agent: z.object({
    name: z.string().min(1).max(24),
    tone: z.enum(['concise', 'warm', 'playful', 'formal']),
    confirmLevel: z.enum(['low', 'medium', 'high']).describe('How often the agent asks before acting'),
    voiceFirst: z.boolean(),
  }),
  privacy: z.enum(['local-first', 'balanced', 'cloud-ok']),
  favoriteApps: z.array(z.string()).max(12),
  notes: z.string().max(400).describe('Anything else the agent should remember about this person'),
})
export type UXP = z.infer<typeof UXP>

/** Raw answers captured by the wizard before they are interpreted into a UXP. */
export interface InterviewAnswers {
  nameAndPurpose: string
  purposeChips: string[]
  workStyleChips: string[]
  workStyleText: string
  textScale: number
  mode: 'light' | 'dark' | 'auto'
  highContrast: boolean
  reducedMotion: boolean
  notifications: 'immediate' | 'batched' | 'quiet'
  agentName: string
  tone: 'concise' | 'warm' | 'playful' | 'formal'
  confirmLevel: 'low' | 'medium' | 'high'
  privacy: 'local-first' | 'balanced' | 'cloud-ok'
  apps: string
  anythingElse: string
}

export const emptyAnswers: InterviewAnswers = {
  nameAndPurpose: '',
  purposeChips: [],
  workStyleChips: [],
  workStyleText: '',
  textScale: 1,
  mode: 'auto',
  highContrast: false,
  reducedMotion: false,
  notifications: 'batched',
  agentName: '',
  tone: 'warm',
  confirmLevel: 'medium',
  privacy: 'balanced',
  apps: '',
  anythingElse: '',
}
