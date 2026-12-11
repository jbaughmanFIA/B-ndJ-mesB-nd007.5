import type { InterviewAnswers, UXP, ArchetypeWeights } from '../schema/uxp'
import type { UISchema, Widget, DeltaResult } from '../schema/ui'
import type { Plan } from '../tools/types'

/**
 * Deterministic provider. Runs with no model at all.
 * Used as the offline fallback and as the baseline for comparing model output.
 */

const PURPOSE_HUE: Record<string, number> = {
  work: 215,
  school: 150,
  creative: 290,
  family: 25,
  browsing: 200,
  gaming: 340,
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n))
}

function has(text: string, ...words: string[]) {
  const t = text.toLowerCase()
  return words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t))
}

export function answersToUXP(a: InterviewAnswers): UXP {
  const all = `${a.nameAndPurpose} ${a.workStyleText} ${a.anythingElse} ${a.workStyleChips.join(' ')} ${a.purposeChips.join(' ')}`
  const firstWord = a.nameAndPurpose.trim().split(/[\s,.]+/)[0]
  const userName = firstWord && firstWord.length <= 20 ? firstWord : 'Friend'

  const arch: ArchetypeWeights = {
    focus: clamp01(0.2 + (has(all, 'one thing', 'focus', 'distract', 'calm', 'simple') ? 0.6 : 0)),
    power: clamp01(0.1 + (has(all, 'many windows', 'keyboard', 'shortcut', 'terminal', 'code', 'developer', 'software', 'engineer', 'spreadsheet') ? 0.7 : 0)),
    accessible: clamp01(
      (a.highContrast ? 0.4 : 0) + (a.textScale >= 1.3 ? 0.4 : 0) + (has(all, 'vision', 'see', 'hear', 'read aloud', 'accessib') ? 0.5 : 0),
    ),
    kid: clamp01(has(all, 'kid', 'child', 'son', 'daughter', 'homework', 'parent') ? 0.8 : 0),
    creator: clamp01(has(all, 'creative', 'design', 'draw', 'video', 'photo', 'music', 'write', 'art') ? 0.8 : 0.05),
  }

  const density: UXP['density'] = arch.power > 0.5 ? 'dense' : arch.focus > 0.5 || arch.accessible > 0.5 ? 'sparse' : 'comfortable'
  const voice = clamp01((has(all, 'talk', 'voice', 'speak', 'say') ? 0.8 : 0.2) + arch.accessible * 0.3)
  const keyboard = clamp01(has(all, 'keyboard', 'shortcut', 'type') ? 0.9 : 0.4)
  const touch = clamp01(has(all, 'touch', 'tablet', 'finger') ? 0.9 : 0.3)

  const hueSource = a.purposeChips.find((c) => c in PURPOSE_HUE)
  const accentHue = hueSource ? PURPOSE_HUE[hueSource] : 215

  const favoriteApps = a.apps
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12)

  return {
    userName,
    primaryGoals: a.purposeChips.length ? a.purposeChips : ['general'],
    archetypes: arch,
    density,
    modality: { voice, text: 0.7, keyboard, touch },
    visual: {
      mode: a.mode,
      contrast: a.highContrast ? 'high' : 'normal',
      textScale: a.textScale,
      motion: a.reducedMotion ? 'reduced' : 'full',
      accentHue,
    },
    notifications: a.notifications,
    agent: {
      name: a.agentName.trim() || 'Sol',
      tone: a.tone,
      confirmLevel: a.confirmLevel,
      voiceFirst: voice > 0.6,
    },
    privacy: a.privacy,
    favoriteApps,
    notes: a.anythingElse.slice(0, 400),
  }
}

function dominant(arch: ArchetypeWeights): keyof ArchetypeWeights {
  return (Object.entries(arch) as [keyof ArchetypeWeights, number][]).sort((x, y) => y[1] - x[1])[0][0]
}

export function uxpToUI(uxp: UXP): UISchema {
  const d = dominant(uxp.archetypes)
  const mode: 'light' | 'dark' =
    uxp.visual.mode === 'auto' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : uxp.visual.mode

  const apps = uxp.favoriteApps.length ? uxp.favoriteApps : ['Browser', 'Mail', 'Docs', 'Files']
  const widgets: Widget[] = []
  const agentCard: Widget = {
    type: 'agentCard',
    id: 'agent',
    size: d === 'focus' || d === 'accessible' ? 'l' : 'm',
    prompt: `Hi ${uxp.userName}. What are we doing today?`,
    suggestions: suggestionsFor(d, apps),
  }

  let layout: UISchema['layout']
  let name: string
  let rationale: string

  switch (d) {
    case 'focus':
      layout = { kind: 'single', agentPlacement: 'center', columns: 1 }
      name = 'Quiet Focus'
      rationale = 'You said you like one thing at a time, so there is a single surface, a timer, and nothing competing for attention.'
      widgets.push(agentCard, { type: 'focusTimer', id: 'timer', size: 'm', defaultMinutes: 25 }, { type: 'tasks', id: 'tasks', size: 'm', title: 'Today', seed: [] })
      break
    case 'power':
      layout = { kind: 'grid', agentPlacement: 'dock-right', columns: 3 }
      name = 'Command Deck'
      rationale = 'Keyboard-first and dense. The command bar is the primary entry point; the agent sits in a dock so it never steals the center.'
      widgets.push(
        { type: 'launcher', id: 'launch', size: 's', title: 'Launch', apps, style: 'list' },
        { type: 'tasks', id: 'tasks', size: 'm', title: 'Queue', seed: [] },
        { type: 'notes', id: 'scratch', size: 'm', title: 'Scratch', placeholder: 'Paste, think, type…' },
        { type: 'feed', id: 'feed', size: 'm', title: 'Signals', topics: uxp.primaryGoals },
        { type: 'clock', id: 'clock', size: 's', showDate: true, greeting: false },
        agentCard,
      )
      break
    case 'accessible':
      layout = { kind: 'single', agentPlacement: 'center', columns: 1 }
      name = 'Clear & Large'
      rationale = 'Large targets, high contrast, and the agent narrates and confirms each action so nothing happens silently.'
      widgets.push(agentCard, { type: 'launcher', id: 'launch', size: 'l', title: 'Open', apps: apps.slice(0, 6), style: 'icons' }, { type: 'clock', id: 'clock', size: 'l', showDate: true, greeting: true })
      break
    case 'kid':
      layout = { kind: 'grid', agentPlacement: 'dock-bottom', columns: 2 }
      name = 'Playground'
      rationale = 'A curated set of apps, a friendly helper, and nothing that leads off the map.'
      widgets.push({ type: 'launcher', id: 'launch', size: 'l', title: 'My Stuff', apps: apps.slice(0, 6), style: 'icons' }, agentCard, { type: 'tasks', id: 'tasks', size: 'm', title: 'To do', seed: ['Homework', 'Read 20 minutes'] })
      break
    case 'creator':
      layout = { kind: 'sidebar', agentPlacement: 'dock-right', columns: 2 }
      name = 'Studio'
      rationale = 'Canvas first. The agent handles files, assets, and exports from the side so the work stays in the middle.'
      widgets.push({ type: 'canvas', id: 'canvas', size: 'l', title: 'Canvas' }, agentCard, { type: 'launcher', id: 'launch', size: 's', title: 'Tools', apps, style: 'list' }, { type: 'notes', id: 'ideas', size: 's', title: 'Ideas', placeholder: 'Capture a thought…' })
      break
  }

  return {
    version: 1,
    name,
    rationale,
    theme: {
      mode,
      accentHue: uxp.visual.accentHue,
      contrast: uxp.visual.contrast,
      textScale: uxp.visual.textScale,
      radius: d === 'kid' ? 'round' : d === 'power' ? 'sharp' : 'soft',
      motion: uxp.visual.motion,
    },
    density: uxp.density,
    layout,
    commandBar: {
      enabled: uxp.modality.keyboard > 0.6 || d === 'power',
      position: 'top',
      placeholder: `Ask ${uxp.agent.name} or type a command…`,
    },
    notifications: uxp.notifications,
    agent: {
      name: uxp.agent.name,
      tone: uxp.agent.tone,
      confirmLevel: uxp.agent.confirmLevel,
      voiceFirst: uxp.agent.voiceFirst,
      narrateActions: d === 'accessible' || uxp.agent.confirmLevel === 'high',
    },
    widgets,
  }
}

function suggestionsFor(d: keyof ArchetypeWeights, apps: string[]): string[] {
  switch (d) {
    case 'focus':
      return ['Start a 25 minute focus block', 'What is my one thing today?', 'Silence everything for an hour']
    case 'power':
      return [`Open ${apps[0]} and ${apps[1] ?? 'Files'} side by side`, 'Summarize my queue', 'Make it denser']
    case 'accessible':
      return ['Read this to me', 'Make the text bigger', 'Call someone']
    case 'kid':
      return ['Help me with homework', 'Tell me a fun fact', 'Set a reading timer']
    case 'creator':
      return ['Export the canvas as PNG', 'Find my latest files', 'Make it darker']
  }
}

/** Keyword-based delta. Enough to show the loop works without a model. */
export function applyDeltaHeuristic(ui: UISchema, instruction: string): DeltaResult {
  const next: UISchema = structuredClone(ui)
  const changes: string[] = []
  const t = instruction.toLowerCase()

  if (has(t, 'calm', 'quiet', 'simpler', 'less', 'minimal')) {
    next.density = 'sparse'
    next.notifications = 'quiet'
    next.widgets = next.widgets.slice(0, 3)
    next.theme.motion = 'reduced'
    changes.push('made it calmer: fewer widgets, quiet notifications, reduced motion')
  }
  if (has(t, 'dense', 'more info', 'compact', 'busier')) {
    next.density = 'dense'
    if (!next.widgets.some((w) => w.type === 'feed')) next.widgets.push({ type: 'feed', id: `feed-${Date.now()}`, size: 'm', title: 'Signals', topics: ['news'] })
    changes.push('increased density')
  }
  if (has(t, 'dark')) {
    next.theme.mode = 'dark'
    changes.push('switched to dark mode')
  }
  if (has(t, 'light mode', 'lighter', 'bright')) {
    next.theme.mode = 'light'
    changes.push('switched to light mode')
  }
  if (has(t, 'bigger', 'larger')) {
    next.theme.textScale = Math.min(1.8, +(next.theme.textScale + 0.15).toFixed(2))
    changes.push('increased text size')
  }
  if (has(t, 'smaller')) {
    next.theme.textScale = Math.max(0.9, +(next.theme.textScale - 0.15).toFixed(2))
    changes.push('decreased text size')
  }
  if (has(t, 'contrast')) {
    next.theme.contrast = next.theme.contrast === 'high' ? 'normal' : 'high'
    changes.push(`toggled contrast to ${next.theme.contrast}`)
  }
  const colorMatch = t.match(/\b(red|orange|yellow|green|teal|blue|purple|pink)\b/)
  if (colorMatch) {
    const hues: Record<string, number> = { red: 0, orange: 25, yellow: 50, green: 140, teal: 175, blue: 215, purple: 280, pink: 330 }
    next.theme.accentHue = hues[colorMatch[1]]
    changes.push(`accent set to ${colorMatch[1]}`)
  }
  const removeMatch = t.match(/remove (?:the )?(\w+)/)
  if (removeMatch) {
    const before = next.widgets.length
    next.widgets = next.widgets.filter((w) => !w.type.toLowerCase().includes(removeMatch[1]) && !('title' in w && w.title.toLowerCase().includes(removeMatch[1])))
    if (next.widgets.length < before) changes.push(`removed ${removeMatch[1]}`)
  }
  if (has(t, 'add a timer', 'add timer', 'focus timer') && !next.widgets.some((w) => w.type === 'focusTimer')) {
    next.widgets.push({ type: 'focusTimer', id: `timer-${Date.now()}`, size: 'm', defaultMinutes: 25 })
    changes.push('added a focus timer')
  }
  if (has(t, 'add notes', 'add a note', 'scratchpad') && !next.widgets.some((w) => w.type === 'notes')) {
    next.widgets.push({ type: 'notes', id: `notes-${Date.now()}`, size: 'm', title: 'Notes', placeholder: 'Type here…' })
    changes.push('added notes')
  }
  if (next.widgets.length === 0) next.widgets = [ui.widgets[0]]

  return {
    ui: next,
    explanation: changes.length ? `${ui.agent.confirmLevel === 'high' ? 'Proposed:' : 'Done —'} ${changes.join('; ')}.` : "I didn't recognize that (offline mode). Try: calmer, denser, dark, bigger, add a timer, remove feed.",
    uxpUpdates: changes,
  }
}

/** Regex intent parser. Mirrors the PLAN_SYSTEM rules so offline behaviour matches the model's. */
export function planHeuristic(ui: UISchema, text: string): Plan {
  const t = text.trim()
  const l = t.toLowerCase()
  const name = ui.agent.name
  const say = (concise: string, warm: string) => (ui.agent.tone === 'concise' || ui.agent.tone === 'formal' ? concise : warm)

  let m: RegExpMatchArray | null
  if ((m = l.match(/^(?:open|launch|go to|start)\s+(?!a |the )(.+?)(?:\s+and\s+(.+))?$/)) && !/(timer|focus|pomodoro)/.test(m[1])) {
    return { action: 'open_app', args: { name: m[1].trim() }, reply: say(`Opening ${m[1]}.`, `Sure — opening ${m[1]}.`) }
  }
  if ((m = l.match(/(?:remind me|tell me|ping me|let me know)\s*(?:to|that|about)?\s*(.+?)\s*(?:in\s+(\d+)\s*(min|minute|minutes|sec|second|seconds|hour|hours|h|m|s)\b)?$/))) {
    const n = m[2] ? +m[2] : 0
    const unit = m[3] ?? ''
    const secs = /^h/.test(unit) ? n * 3600 : /^m/.test(unit) ? n * 60 : n
    const body = m[1].replace(/\s+in\s+\d+\s*\w+$/, '').trim()
    return { action: 'notify', args: { title: 'Reminder', body: body || t, inSeconds: secs }, reply: say('Reminder set.', `Got it — I'll remind you.`) }
  }
  if ((m = l.match(/(?:focus|pomodoro|timer)(?:.*?(\d+)\s*min)?/)) && /(start|begin|focus block|pomodoro|set a timer|timer for)/.test(l)) {
    const minutes = m[1] ? +m[1] : 25
    return { action: 'start_focus', args: { minutes }, reply: say(`${minutes} minutes. Go.`, `Starting ${minutes} minutes of focus. I'll keep things quiet.`) }
  }
  if ((m = l.match(/^(?:remember|note|keep in mind)(?:\s+that)?\s+(.+)$/)) || (m = l.match(/^(i (?:prefer|like|hate|never|always|usually)\s+.+)$/))) {
    return { action: 'remember', args: { fact: m[1].trim() }, reply: say('Noted.', `I'll remember that.`) }
  }
  if (/(pick|choose|select|upload)\s+(a\s+)?file/.test(l)) {
    return { action: 'pick_file', args: {}, reply: say('Choose a file.', 'Pick a file and I will take a look.') }
  }
  if ((m = l.match(/(?:email|e-mail|mail)\s+(\S+@\S+|[a-z]+)(?:\s+(?:about|saying|that)\s+(.+))?/))) {
    return { action: 'send_email', args: { to: m[1], title: m[2]?.slice(0, 60) ?? '', body: m[2] ?? '' }, reply: say(`Draft to ${m[1]}.`, `I'll draft that to ${m[1]} — check it before it goes.`) }
  }
  if (/(factory reset|wipe|erase everything|powerwash|delete all my data)/.test(l)) {
    return { action: 'factory_reset', args: {}, reply: say(`I can't do that. Use system settings yourself.`, `That's one I'm not allowed to do for you — it has to be you, in system settings.`) }
  }
  if (/(calm|dense|dark|light|bigger|smaller|larger|contrast|remove|add (a |the )?(timer|note|feed|clock|launcher)|color|colour|red|blue|green|purple|orange|pink|teal|layout|theme|widget|compact|minimal|busier)/.test(l)) {
    return { action: 'adjust_shell', args: { instruction: t }, reply: '' }
  }
  if (/^(hi|hello|hey|thanks|thank you|who are you|what can you do|help)\b/.test(l)) {
    return {
      action: 'reply',
      args: {},
      reply: say(
        `${name}. I can adjust this shell, open apps, set reminders, start focus blocks, remember preferences, and draft email.`,
        `Hi! I'm ${name}. I can reshape this shell, open your apps, set reminders, run focus blocks, remember what you like, and draft email. What would help?`,
      ),
    }
  }
  return { action: 'reply', args: {}, reply: say(`Offline mode — I didn't catch that. Try "open Gmail", "remind me in 10 minutes", or "make it calmer".`, `I'm in offline mode and didn't quite get that. Try "open Gmail", "remind me in 10 minutes", or "make it calmer".`) }
}
