# Agent OS — Phase 0/1 prototype

Proves the core loop from the feasibility analysis (`docs/feasibility.md` §6, §9):

```
setup interview → UXP (profile) → model structured output → UI schema → deterministic renderer
                                                  ↑
                        "make it calmer" deltas ──┘  (with confirm tiers, undo, audit log)
```

The agent **never emits code**. It emits an instance of `src/schema/ui.ts`; the renderer draws it.

## Run

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev        # http://localhost:5173
```

Works with **no API key** via a deterministic fallback. To use real models:

- **Gemini cloud** — paste a test key under *Configure models…* on the setup screen, or *Models* in the agent panel (stored in browser localStorage). It is accessible to scripts and extensions; use only on a trusted device, never use a production key, and clear it in Models when finished. `VITE_GEMINI_API_KEY` is not used: Vite embeds such values in publicly downloadable builds. If a cloud call fails, the app falls back and records the reason in the agent panel's *Activity* tab.
- **Gemini Nano on-device** — open in Chrome 138+ with built-in AI (default on Chromebook Plus). Detected automatically.

Routing (`src/agent/provider.ts`): generation prefers cloud → Nano → heuristic; deltas prefer Nano → cloud → heuristic; `privacy = local-first` never calls the cloud.

## Exit criterion

Three people with different archetypes get visibly different, usable UIs. Click a persona on the first screen:

| Persona | Result |
|---|---|
| Maya — focused writer | "Quiet Focus": single column, centered agent, timer, sparse |
| Dev — power user | "Command Deck": ⌘K bar, dark, dense 3-col grid, agent docked right |
| Rosa — low vision | "Clear & Large": 160% text, high contrast, big icon launcher, every change requires Yes/No |

## Layout

```
src/schema/uxp.ts      User Experience Profile (Zod) + raw interview answers
src/schema/ui.ts       UI schema (Zod) + Gemini-compatible JSON Schema export
src/agent/provider.ts  Gemini cloud / Prompt API (Nano) / heuristic providers + Router
src/agent/heuristic.ts Deterministic fallback mapper and delta engine
src/agent/store.ts     localStorage persistence (UXP, baseline UI, current UI, audit, memories)
src/agent/runtime.ts   Plan → policy decision → tool execution
src/tools/types.ts     Tool API v0: risk tiers, `decide()` policy, Plan schema, ToolDef
src/tools/browser.ts   Browser-shim implementations of the v0 tools
src/wizard/            7-step guided setup + demo personas
src/shell/             Renderer: theme tokens, layouts, widgets, agent panel, toasts
```

## Phase 1: Tool API v0 and policy tiers

Every message now goes `planner → policy → tool`. The planner (cloud, Nano or heuristic — same `Plan` schema for all three) returns exactly one action; the policy engine decides from the tool's tier and the user's `confirmLevel`; the runtime executes or asks.

| Tier | Meaning | v0 tools | Policy |
|---|---|---|---|
| 0 | Reversible, in-shell | `adjust_shell`, `start_focus` | always allowed (UI changes still honour `confirmLevel = high`) |
| 1 | Read, open, or local preference | `open_app`, `pick_file`, `notify`, `remember` | allowed; Yes/No when `confirmLevel = high` |
| 2 | External side effects | `send_email` | always Yes/No |
| 3 | Destructive / system-wide | `factory_reset` | always blocked, shown with a badge |

Outcomes are written to the Activity log (`tool`, `reply`, `blocked`, plus `fallback` when a model provider fails) and are undoable where the tool is a shell change.

Try: *Open Gmail*, *Remind me to stretch in 1 minute*, *Start a 25 minute focus block*, *Remember that I hate popups*, *email bob@example.com about lunch*, *Factory reset*.

### Browser-shim limits

Tools are implemented against web APIs only: `open_app` → `window.open` (falls back to a link if popups are blocked), `notify` → in-app toast, `send_email` → `mailto:`, `pick_file` → file input. Real actuation (window management, settings, files) needs the Phase 2 D-Bus agent daemon.

### Running as a ChromeOS kiosk

The app ships as an installable PWA (`vite-plugin-pwa`, fullscreen display, offline precache).

1. `npm run build` and host `dist/` over HTTPS.
2. Enroll a ChromeOS Flex / Chromebook device in Google Admin.
3. Admin console → *Devices → Chrome → Apps & extensions → Kiosks* → add by URL → set as auto-launch.
4. For testing on a trusted device only, paste a test key in *Models* on first boot. Do not put keys in a hosted build. A production deployment needs a properly authenticated backend.

On a Chromebook Plus with Chrome 138+, the Prompt API is detected and deltas/plans run on Gemini Nano with no network.
