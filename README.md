# Agent OS — Phase 0 prototype

Proves the core loop from the feasibility analysis (`../agent-os-feasibility.md` §6, §9):

```
setup interview → UXP (profile) → model structured output → UI schema → deterministic renderer
                                                  ↑
                        "make it calmer" deltas ──┘  (with confirm tiers, undo, audit log)
```

The agent **never emits code**. It emits an instance of `src/schema/ui.ts`; the renderer draws it.

## Run

```sh
npm install
npm run dev        # http://localhost:5173
```

Works with **no API key** via a deterministic fallback. To use real models:

- **Gemini cloud** — paste a key in *Models* (stored in localStorage) or set `VITE_GEMINI_API_KEY` in `.env`.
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
src/wizard/            7-step guided setup + demo personas
src/shell/             Renderer: theme tokens, layouts, widgets, agent panel
```

## What's deliberately not here

No real OS actuation (open apps, settings, files). That's Phase 1's tool API. Launcher clicks and suggestions are routed to the agent as text so the seam is visible.
