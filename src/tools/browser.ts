import type { ToolDef, ToolName, ToolContext, ToolResult } from './types'

/**
 * Browser-shim implementations of Tool API v0 (Phase 1, Option B).
 * These run inside a stock browser / ChromeOS kiosk PWA with no OS privileges.
 * Limitations are reported honestly in results rather than papered over.
 */

const APP_URLS: Record<string, string> = {
  gmail: 'https://mail.google.com',
  mail: 'https://mail.google.com',
  docs: 'https://docs.google.com',
  drive: 'https://drive.google.com',
  photos: 'https://photos.google.com',
  meet: 'https://meet.google.com',
  calendar: 'https://calendar.google.com',
  youtube: 'https://www.youtube.com',
  github: 'https://github.com',
  slack: 'https://app.slack.com',
  notion: 'https://www.notion.so',
  linear: 'https://linear.app',
  figma: 'https://www.figma.com',
  spotify: 'https://open.spotify.com',
  'bbc news': 'https://www.bbc.com/news',
  'vs code': 'https://vscode.dev',
  terminal: 'https://shell.cloud.google.com',
  kindle: 'https://read.amazon.com',
  capcut: 'https://www.capcut.com',
  files: 'https://drive.google.com',
  browser: 'https://www.google.com',
}

export function resolveAppUrl(name: string): string {
  const key = name.trim().toLowerCase()
  if (APP_URLS[key]) return APP_URLS[key]
  if (/^https?:\/\//.test(key)) return name.trim()
  if (/^[\w-]+(\.[\w-]+)+$/.test(key)) return `https://${key}`
  return `https://www.google.com/search?q=${encodeURIComponent(name)}&btnI=1`
}

export const FOCUS_EVENT = 'agentos:focus'

const openApp: ToolDef<{ name?: string }> = {
  name: 'open_app',
  description: 'Open an app or website in a new window.',
  tier: 1,
  params: 'name',
  async run({ name }) {
    if (!name) return { ok: false, summary: 'No app named.' }
    const href = resolveAppUrl(name)
    // Not a user gesture (we awaited a model call), so popup blockers often return null.
    const w = window.open(href, '_blank', 'noopener')
    if (w) return { ok: true, summary: `Opened ${name}.` }
    return { ok: true, summary: `${name} is ready — the browser needs you to click to open it.`, link: { href, label: `Open ${name}` } }
  },
}

const notify: ToolDef<{ title?: string; body?: string; inSeconds?: number }> = {
  name: 'notify',
  description: 'Show a notification now or after a delay (a reminder).',
  tier: 1,
  params: 'title, body, inSeconds',
  async run({ title = 'Reminder', body = '', inSeconds = 0 }) {
    let perm: NotificationPermission = 'denied'
    if ('Notification' in window) perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
    const fire = () => {
      if (perm === 'granted') new Notification(title, { body })
      else window.dispatchEvent(new CustomEvent('agentos:toast', { detail: { title, body } }))
    }
    if (inSeconds > 0) {
      setTimeout(fire, inSeconds * 1000)
      const when = inSeconds >= 60 ? `${Math.round(inSeconds / 60)} min` : `${inSeconds} s`
      return { ok: true, summary: `Reminder set: "${title}" in ${when}${perm !== 'granted' ? ' (in-app; system notifications not permitted)' : ''}.` }
    }
    fire()
    return { ok: true, summary: `Notified: "${title}".` }
  },
}

const startFocus: ToolDef<{ minutes?: number }> = {
  name: 'start_focus',
  description: 'Start a focus timer; adds the timer widget if the shell lacks one.',
  tier: 0,
  params: 'minutes',
  async run({ minutes = 25 }, ctx) {
    let ui = ctx.ui
    if (!ui.widgets.some((w) => w.type === 'focusTimer')) {
      ui = { ...ui, widgets: [...ui.widgets, { type: 'focusTimer', id: `timer-${Date.now()}`, size: 'm', defaultMinutes: minutes }] }
    }
    // Widget picks this up after render.
    setTimeout(() => window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: { minutes } })), 50)
    return { ok: true, summary: `Focus block started: ${minutes} minutes.`, ui }
  },
}

const remember: ToolDef<{ fact?: string }> = {
  name: 'remember',
  description: 'Store a durable fact about the user for future sessions.',
  tier: 1,
  params: 'fact',
  async run({ fact }, ctx) {
    if (!fact) return { ok: false, summary: 'Nothing to remember.' }
    ctx.remember(fact)
    return { ok: true, summary: `Remembered: ${fact}` }
  },
}

const adjustShell: ToolDef<{ instruction?: string }> = {
  name: 'adjust_shell',
  description: 'Change the look or layout of the shell (density, theme, widgets, text size).',
  tier: 0,
  params: 'instruction',
  async run({ instruction }, ctx) {
    if (!instruction) return { ok: false, summary: 'No change described.' }
    const d = await ctx.applyDelta(instruction)
    return { ok: true, summary: d.explanation, ui: d.ui, explanation: d.explanation, uxpUpdates: d.uxpUpdates }
  },
}

const pickFile: ToolDef<Record<string, never>> = {
  name: 'pick_file',
  description: "Let the user choose a file; returns its name and size. The agent can't browse files itself in the browser shim.",
  tier: 1,
  params: '',
  async run() {
    try {
      const picker = (window as Window & { showOpenFilePicker?: () => Promise<{ getFile(): Promise<File> }[]> }).showOpenFilePicker
      if (!picker) return { ok: false, summary: 'File picker not available in this browser.' }
      const [h] = await picker()
      const f = await h.getFile()
      return { ok: true, summary: `You picked ${f.name} (${Math.round(f.size / 1024)} KB).` }
    } catch (e) {
      return { ok: false, summary: (e as Error).name === 'AbortError' ? 'No file chosen.' : `Could not open the picker: ${(e as Error).message}` }
    }
  },
}

const sendEmail: ToolDef<{ to?: string; title?: string; body?: string }> = {
  name: 'send_email',
  description: 'Draft an email to someone (opens the mail app with it filled in).',
  tier: 2,
  params: 'to, title, body',
  async run({ to = '', title = '', body = '' }) {
    const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
    const w = window.open(href, '_blank')
    if (w) return { ok: true, summary: `Drafted an email to ${to || 'someone'}.` }
    return { ok: true, summary: `Email draft ready for ${to || 'someone'}.`, link: { href, label: 'Open draft' } }
  },
}

const factoryReset: ToolDef<Record<string, never>> = {
  name: 'factory_reset',
  description: 'Erase everything and start the device over. Tier 3: the agent can describe it but never do it.',
  tier: 3,
  params: '',
  async run(): Promise<ToolResult> {
    return { ok: false, summary: 'Blocked by policy.' }
  },
}

export const registry: Record<Exclude<ToolName, 'reply'>, ToolDef<never>> = {
  adjust_shell: adjustShell as ToolDef<never>,
  open_app: openApp as ToolDef<never>,
  notify: notify as ToolDef<never>,
  start_focus: startFocus as ToolDef<never>,
  remember: remember as ToolDef<never>,
  pick_file: pickFile as ToolDef<never>,
  send_email: sendEmail as ToolDef<never>,
  factory_reset: factoryReset as ToolDef<never>,
}

export function toolCatalog(): string {
  return Object.values(registry)
    .map((t) => `- ${t.name}(${t.params}) [tier ${t.tier}]: ${t.description}`)
    .join('\n')
}

export type { ToolContext }
