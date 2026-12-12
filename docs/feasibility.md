# Technical Feasibility Analysis: An Agent-First OS on ChromiumOS + Gemini

**Working name:** "Agent OS" (placeholder)
**Date:** December 2026
**Status:** Draft v1

---

## 1. Executive Summary

**Verdict: Feasible, but not as a fork of ChromeOS's system shell.** The viable path is a
*layered* architecture: stock ChromiumOS (or ChromeOS Flex) provides the kernel, security, and
update plumbing, while the agent and the generated UI live in a replaceable shell layer that runs
*on top of* the platform rather than inside it. A deep fork of the Ash system UI is technically
possible but strategically dead on arrival because Google is replacing that layer with Aluminium
OS in 2026–2028.

| Question | Answer | Confidence |
|---|---|---|
| Can we boot a custom OS image from ChromiumOS source? | Yes, well-documented | High |
| Can we replace the ChromeOS desktop with an agent-driven UI? | Yes, via kiosk/PWA shell; not by patching Ash | High |
| Can Gemini run on-device? | Gemini Nano: **no** (not redistributable). Gemma via LiteRT-LM: **yes** | High |
| Can the agent *act* on the OS (open apps, change settings, file ops)? | Partially. Web/PWA surface: yes. Native OS settings: limited without fork | Medium |
| Can the agent generate a per-user UI safely? | Yes, if constrained to a component schema, not free-form code | High |
| Is the timing right? | Risky — platform is mid-transition to Aluminium OS | Medium |

**Recommended build:** Phase 1 as a *ChromeOS Flex + kiosk-mode PWA shell* prototype in weeks,
not months. Prove the setup-wizard → generated-UI loop before touching the OS image.

---

## 2. What the Concept Requires

Breaking the vision into technical requirements:

| # | Requirement | What it actually means |
|---|---|---|
| R1 | "Based totally on an AI agent" | The agent is the primary input/output loop, not a sidebar. It must observe state, plan, and act. |
| R2 | "User picks their experience at set-up" | OOBE-stage guided interview → persistent user profile → UI generation. |
| R3 | "Totally unique to the user interface" | UI is *composed per user* from the profile, not a theme picker. |
| R4 | "Groundwork of ChromeOS at its newest level" | Kernel, verified boot, sandboxing, Crostini/ARC, auto-update, enterprise enrollment. |
| R5 | "Agent based on Gemini" | Gemini model family — on-device where possible, cloud where necessary. |

---

## 3. Platform Analysis: ChromiumOS in Late 2026

### 3.1 What you get for free

- **Build system:** `repo` / `cros_sdk` / `cros build-packages` / `cros build-image`. Produces a
  bootable image. ~90 min first build on 4 cores; incremental thereafter. No ISO is distributed —
  you build it.
- **Security model:** Verified boot, dm-verity rootfs, per-process sandboxing (minijail), user data
  encryption, and a strong update-rollback story. This is the single best reason to use ChromiumOS
  as a base — rebuilding this from scratch would take years.
- **App runtimes:** Chromium (web/PWA), Crostini (Linux VM via crosvm), ARCVM (Android, *ChromeOS
  proper only — not in Flex or vanilla ChromiumOS*), Borealis (Steam).
- **Compositor:** Exo (Wayland server) already hosts Android, Linux, and formerly Lacros windows.
  Any Wayland client can be surfaced in the shell.
- **Downstream precedent:** ChromeOS Flex (Google), FydeOS/openFyde (commercial fork with Android
  subsystem), Chromium OS for Raspberry Pi. Forks are a proven path.

### 3.2 The hard constraint: Ash is monolithic

The system UI (login, shelf, launcher, window manager, settings, system tray) is **ash-chrome**, a
single C++ binary that is also the browser. The Lacros project tried to split this and was
**cancelled in 2024**. Consequences:

- You cannot swap the desktop shell the way you would on a Linux distro (no "replace GNOME with X").
- Modifying the shell means patching Chromium's `ash/` and `chrome/browser/ash/` trees and carrying
  those patches across a 4-week release cadence. This is a multi-engineer, permanent maintenance tax.
- The system settings UI is a WebUI (`chrome://os-settings`) backed by Mojo IPC to C++ handlers.
  The agent *can* drive it as a web surface, but cannot call the backing handlers directly without
  a fork.

### 3.3 Platform transition risk: Aluminium OS

Google is merging ChromeOS into Android. Current public signals:

- Sameer Samat (Android Ecosystem President) reaffirmed a **2026 debut** target.
- Antitrust court filings show the "fastest path" is **commercial testing late 2026, full release
  2028**.
- ChromeOS proper will be maintained through **~2033–2034** for the 10-year hardware commitment,
  focused on enterprise/education.
- Aluminium OS = Android kernel/runtime + Android app model + deeper Gemini integration.

**Implication:** Any investment in patching Ash depreciates to zero by 2028. Any investment in a
*platform-agnostic shell layer* (web/PWA-based, talking to the OS through stable APIs) carries
forward to Aluminium OS, where Android's accessibility/intents model is actually *more* agent-
friendly than ChromeOS's.

---

## 4. Model Analysis: Gemini in Late 2026

### 4.1 On-device

| Option | Availability | Redistributable in your own OS? | Notes |
|---|---|---|---|
| **Gemini Nano** (via Chrome Prompt API) | Chrome 148+ on Chromebook Plus, Win, Mac, Linux | **No** — weights ship inside Chrome's component updater under Google's terms | Usable *if* your shell runs inside Chromium on a stock image. Not usable on a forked image you control the binary of. |
| **Gemma 3/4** via **LiteRT-LM** | Open-source C++ engine (preview); open weights | **Yes** | This is the real on-device option for a custom OS. Same engine that powers Nano in Chrome. Runs on CPU/GPU/NPU. |
| MediaPipe LLM Inference API | Open-source | Yes | Higher-level wrapper over LiteRT-LM. |

**Hardware floor:** Gemini Nano on Chromebook Plus requires ≥8 GB RAM and a qualifying CPU/NPU. For
Gemma-class models (2B–4B params, int4), budget **4–6 GB RAM headroom** and expect 10–30 tok/s on
2024–2026 Chromebook silicon without an NPU. Setup-wizard latency targets (<2 s to first token) are
achievable; full UI generation is better done once, cached, and incrementally refined.

### 4.2 Cloud

- **Gemini 3.x / 4 API** with function calling, structured output (JSON schema), and **Computer
  Use (Preview)** supporting `browser`, `mobile`, and `desktop` environments.
- Computer Use returns a `safety_decision` per action: `allowed`, `require_confirmation`, or
  `blocked`. Opt-in prompt-injection screenshot detection. This is a ready-made permission
  primitive for R1.
- Pricing (Gemini 3.8 Flash): ~$0.75/M input, $3.75/M output through 2026, doubling Jan 2027.
  Context caching available. An always-on agent with screenshot-based perception is **expensive**;
  perception should be *structural* (accessibility tree, DOM, app state) wherever possible, with
  screenshots as a fallback.
- **Gemini Spark** (Google's 24/7 personal agent) and "auto browse" in Chrome desktop are shipping
  in the same window. This is both validation and competition — see §8.

### 4.3 Hybrid routing (recommended)

```
                 ┌──────────────────────────────────────────┐
  user intent ──▶│ Router (on-device, tiny classifier)      │
                 └───────┬──────────────────┬───────────────┘
                         │                  │
            local-safe   │                  │  needs reasoning /
            low-latency  ▼                  ▼  web / long context
              ┌──────────────────┐   ┌────────────────────────┐
              │ Gemma via        │   │ Gemini 3.x/4 (cloud)   │
              │ LiteRT-LM        │   │ + function calling     │
              │ - UI tweaks      │   │ + computer use         │
              │ - quick commands │   │ - setup interview      │
              │ - offline mode   │   │ - full UI generation   │
              └──────────────────┘   └────────────────────────┘
```

Offline must degrade gracefully: cached UI continues to work; agent falls back to local model with
a reduced tool set.

---

## 5. Architecture Options

### Option A — Deep Fork (patch Ash)

Replace launcher/shelf/OOBE inside ash-chrome with agent-driven equivalents.

- **Pros:** Full control. Native settings access. Fastest UI.
- **Cons:** Permanent Chromium patch burden (~4-week rebase cycle). Needs 4–8 senior C++ engineers.
  No ARCVM on non-Google images (Play licensing). Obsolete when Aluminium ships.
- **Feasibility:** Technically yes. **Strategically no.**

### Option B — Layered Shell on Stock Image (recommended for Phase 1–2)

Run ChromeOS Flex or a minimal ChromiumOS image. Configure a **kiosk-mode PWA** as the primary
surface. The PWA *is* the desktop: it hosts the setup wizard, the agent chat/voice loop, and the
generated UI. Apps open as windows managed alongside it.

- **Pros:** Zero OS patches. Ships in weeks. Uses Gemini Nano via Prompt API on Chromebook Plus
  (stock Chrome). Carries forward to Aluminium OS as an Android app/PWA. Enterprise-enrollable
  today.
- **Cons:** Agent cannot change native OS settings except by driving `chrome://os-settings` as a
  web surface. Shelf/system tray still visible unless kiosk hides them (it does in true kiosk mode,
  but then multi-app windowing is constrained). No deep file-system or process control.
- **Feasibility:** **High.** This is a product you can demo.

### Option C — Layered Shell + Privileged Agent Daemon (recommended for Phase 3)

Option B, plus a custom ChromiumOS image that adds **one** system service: an agent daemon running
with a scoped D-Bus policy that exposes a small, audited tool API (settings, files, app lifecycle,
network, Crostini control). The PWA shell talks to it over a local socket/WebSocket.

- **Pros:** Real OS actuation without touching Ash. Patch surface is *additive* (new ebuild + D-Bus
  policy), not a fork of Chromium — far cheaper to rebase. Daemon can also host LiteRT-LM.
- **Cons:** Requires building and signing your own image; loses Google's Flex update channel. Must
  maintain your own update server (Omaha-compatible — Nebraska is open source). Verified boot keys
  are yours.
- **Feasibility:** **Medium-high.** 2–3 platform engineers, 3–6 months to a stable image.

### Option D — Wait for Aluminium OS

Build the shell as an Android launcher + accessibility service + Gemini agent.

- **Pros:** Android's launcher replacement, `AccessibilityService`, intents, and App Functions
  (Android 16+) are *designed* for exactly this. Google's own agent integration will be deeper.
- **Cons:** Platform not public until late 2026 testing / 2028 GA. Can't ship on it today.
- **Feasibility:** Unknown until SDK ships. **Design for it now; target it later.**

### Recommendation

**B → C → D.** Build the shell as a platform-agnostic web/PWA layer with a narrow, well-defined
"OS tool API" behind it. Implement that API first as a browser-only shim (B), then as a ChromiumOS
daemon (C), then as an Android service on Aluminium (D). The agent, setup wizard, and UI generator
never change.

---

## 6. The UI Generation Problem (R2, R3)

"Totally unique to the user" is the most novel claim and the biggest risk. Two approaches:

### 6.1 Free-form generation (agent writes HTML/CSS/JS)

Maximum uniqueness. **Not recommended.** Problems: accessibility regressions, inconsistent
behavior, security (generated code with OS privileges), untestable, and users cannot form stable
habits if the UI drifts.

### 6.2 Constrained composition (agent fills a schema) — **recommended**

Define a **UI schema** (JSON) over a vetted component library: panels, launchers, feeds, timers,
widgets, command bars, layouts, density, color system, input modality (voice/text/touch/keyboard
weights), notification policy. The setup interview produces a **User Experience Profile (UXP)**;
the agent maps UXP → UI schema via structured output; a deterministic renderer draws it.

```
Setup interview ──▶ UXP (JSON) ──▶ Gemini structured output ──▶ UI Schema ──▶ Renderer
                       │                                            ▲
                       └── stored, editable, portable ──────────────┘
                                (user can say "make it calmer" → delta)
```

Properties this gives you:

- **Uniqueness** across a combinatorial space (layout × density × modality × widgets × palette ×
  agent persona × automation rules) while every output is tested and accessible.
- **Stability:** changes are deltas the user requests, not surprises.
- **Portability:** same UXP + schema renders on ChromeOS, Aluminium, or anywhere.
- **Safety:** the agent never emits executable code into a privileged context.

**Example experience archetypes** the wizard might converge on (the agent interpolates between
them rather than picking one):

| Archetype | Characteristics |
|---|---|
| Minimal / Focus | One task surface, agent is voice-first, notifications batched |
| Power / Dense | Command bar, keyboard-first, multi-pane, agent as copilot in the corner |
| Accessible / Large | High contrast, large targets, agent narrates and confirms every action |
| Kid / Managed | Curated app set, agent enforces policy, parent dashboard |
| Creator | Canvas-first, agent handles file/asset ops and exports |

---

## 7. Security and Trust Model

An agent that can act on the OS is a new attack surface. Non-negotiables:

1. **Capability-scoped tools.** The agent gets a finite, declared tool list. No shell access. Each
   tool has a risk tier.
2. **Confirmation tiers.** Map to Gemini Computer Use's `allowed / require_confirmation / blocked`
   and extend: Tier 0 (UI cosmetic) auto; Tier 1 (open app, read file) auto with undo; Tier 2
   (write/delete/send/pay/settings) confirm; Tier 3 (credentials, device policy, factory reset)
   blocked for the agent.
3. **Prompt injection defense.** Screenshots and web content are untrusted. Enable injection
   detection; prefer structural perception; isolate web content the agent reads from the tool
   execution context.
4. **Audit log.** Every agent action is logged locally and surfaced to the user ("what did you do
   today?"). Required for enterprise and for user trust.
5. **Data boundary.** UXP, conversation history, and screen perception stay on-device by default.
   Cloud calls send minimal context. Make this a visible setting chosen during setup.
6. **Inherit ChromeOS guarantees.** Verified boot, sandboxing, and update rollback remain intact
   because Options B/C do not weaken them.

---

## 8. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Google ships the same thing (Gemini Spark + auto browse + Aluminium) | **High** | Differentiate on *per-user generated experience* and user-owned UXP, not on "has an agent." Target niches Google won't: accessibility, kids, kiosks, vertical enterprise. |
| Aluminium OS makes ChromiumOS work obsolete | High | Keep OS-specific code behind the narrow tool API (Option B/C/D design). |
| Gemini Nano licensing blocks on-device use in a custom image | Medium | Gemma via LiteRT-LM. Confirm license terms before committing. |
| Cloud inference cost for always-on agent | Medium | Local routing, structural perception, context caching, batch background tasks. |
| ARCVM unavailable in custom images (Play licensing) | Medium | Accept web+Linux in Phase 1–3; Android arrives natively with Aluminium. |
| Generated UI feels arbitrary / unstable | Medium | Schema-constrained composition; deltas only on request; "reset to my baseline." |
| Maintaining a signed image + update server (Option C) | Medium | Nebraska/Omaha are open source; budget a platform engineer. |
| Hardware floor excludes low-end Chromebooks | Low–Med | Cloud-only tier for <8 GB devices; local model is an enhancement, not a requirement. |

---

## 9. Phased Plan

### Phase 0 — Prove the loop (2–4 weeks, 1–2 engineers)
- Web app: setup interview → UXP → Gemini structured output → UI schema → renderer.
- Run inside Chrome on a Chromebook Plus using the Prompt API (Nano) for local tasks and the
  Gemini API for generation.
- Exit criterion: three people with different archetypes get visibly different, usable UIs.

### Phase 1 — Kiosk shell on ChromeOS Flex (1–2 months, 2–3 engineers)
- Package as PWA; enroll a Flex device; set kiosk auto-launch.
- Agent tool API v0: open URL/PWA, drive `chrome://os-settings` via Computer Use (browser env),
  file picker, notifications.
- Exit criterion: a user can live in the shell for a day.

### Phase 2 — Custom ChromiumOS image + agent daemon (3–6 months, +2 platform engineers)
- Build image from source; add agent daemon ebuild with D-Bus policy and LiteRT-LM.
- Tool API v1: settings, files, app lifecycle, Crostini control, network.
- Own update server; own signing keys.
- Exit criterion: installs from USB on 2+ reference devices; passes verified boot.

### Phase 3 — Aluminium OS port (when SDK is public)
- Reimplement tool API as Android service + launcher. Shell and agent unchanged.

---

## 10. Open Questions for You

1. **Target users first?** Consumer general-purpose is where Google will compete hardest.
   Accessibility, education, or a vertical (healthcare kiosks, field work) may be a stronger wedge.
2. **Distribution model?** Install-on-your-own-hardware (Flex-style) vs. OEM-preloaded. OEM
   requires Option C and a hardware partner.
3. **How much does the agent *own* vs. *assist*?** "Based totally on an agent" could mean the agent
   is the only shell (radical) or the agent generates a shell the user then uses conventionally
   (pragmatic). Phase 0 should test both.
4. **Business model?** Cloud inference is a recurring cost; subscription, OEM licensing, or
   enterprise seats?

---

## 11. Key Sources

- ChromiumOS build flow and downstream forks: dotlinux.net/blog/chromiumos (Oct 2026)
- Lacros architecture (cancelled): chromium.googlesource.com docs/lacros.md
- Aluminium OS timeline: Android Authority (Mar 2026), PCWorld (Feb 2026)
- Prompt API / Gemini Nano in Chrome 148: developer.chrome.com built-in AI docs (Nov 2026)
- LiteRT-LM open-source engine: developers.googleblog.com (Sep 2025)
- Gemini Computer Use (desktop env, safety_decision): ai.google.dev/gemini-api/docs/computer-use (Oct 2026)
- Gemini 3.8 Flash pricing: aistudio.google.com/docs/models/gemini-3.8-flash
- Chrome at I/O 2026 (Gemini Spark, auto browse): developer.chrome.com/blog/chrome-at-io26
