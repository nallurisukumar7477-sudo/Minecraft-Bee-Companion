# Minecraft Bee Companion

An interactive 3D Minecraft desktop companion for Windows with an independent customization dashboard, conversational AI assistant, in-memory Screen Scan & Observe, native Windows OCR, and local-first AI support powered by Ollama.

**Maintainer:** N. Sukumar (`nallurisukumar7477-sudo`)  
**Repository:** [https://github.com/nallurisukumar7477-sudo/Minecraft-Bee-Companion](https://github.com/nallurisukumar7477-sudo/Minecraft-Bee-Companion)  
**Package Version:** `0.2.0` (`minecraft_pet_v2`)  
**Platform:** Windows (Electron desktop application; primary OCR integration uses Windows Runtime OCR)  
**Status:** Active development

---

## Table of Contents

1. [Product Overview](#product-overview)
2. [Feature Documentation](#feature-documentation)
3. [Application Architecture](#application-architecture)
4. [Technology Stack](#technology-stack)
5. [Screenshots & Visual Documentation](#screenshots--visual-documentation)
6. [Installation Guide (Windows)](#installation-guide-windows)
7. [AI Configuration Guide](#ai-configuration-guide)
8. [Configuration & Customization](#configuration--customization)
9. [Privacy & Security](#privacy--security)
10. [Troubleshooting](#troubleshooting)
11. [Development Guide](#development-guide)
12. [Project Roadmap](#project-roadmap)
13. [Version History](#version-history)
14. [Contributing Guidelines](#contributing-guidelines)
15. [Credits, Copyright & Licensing](#credits-copyright--licensing)
16. [Disclaimer](#disclaimer)

---

## Product Overview

Minecraft Bee Companion renders a transparent, always-on-top 3D Minecraft character directly over the Windows desktop using Electron and Three.js. The companion operates independently of any single window, supports click-through interaction so it does not obstruct normal desktop work, and opens an attached speech bubble or standalone Dashboard window when needed.

Core experience:

- **Floating Desktop Companion:** Transparent full-work-area overlay window with click-through hit testing (`setIgnoreMouseEvents`), automatic roaming, idle sleep, dragging, petting reactions, and right-click controls.
- **Two Playable Characters:** Switch seamlessly between **Bee** (`assets/models/bee.glb`) and **Axolotl** (`assets/models/axolotl.glb`) with distinct procedural animations and pixel-style facial expressions.
- **Independent Dashboard:** Dedicated `BrowserWindow` (`assistant.html`) with live 3D GLB previews (`PetPreview3D.js`), appearance/movement controls, AI provider configuration, privacy controls, and redacted diagnostics. Closing the Dashboard never closes the desktop companion.
- **Conversational AI & Screen Scan:** Right-click the companion to open **Chat** or **Screen Scan & Observe** inside the same comic-style speech bubble, complete with streaming responses, Markdown rendering, syntax-highlighted code blocks, Copy/Copy Code/Regenerate actions, and dynamic pointer tracking.
- **Local-First & Multi-Provider AI:** Works locally with **Ollama** (zero external network traffic) or with **OpenAI**, **Google Gemini**, **Anthropic Claude**, or any **Custom OpenAI-Compatible HTTPS endpoint**.
- **In-Memory OCR & Vision:** Captures the primary display strictly in RAM on explicit user action, optionally extracts row-ordered text via native Windows Runtime OCR (`Windows.Media.Ocr.OcrEngine`) over stdin/stdout with zero disk writes, and sends the analysis request to the active vision-capable model.

---

## Feature Documentation

### Companion & Character Systems

| Feature | Status | Details |
| :--- | :--- | :--- |
| **Floating Desktop Companion** | Implemented | Frameless, transparent, always-on-top Electron overlay covering the primary display `workArea`. Uses `setIgnoreMouseEvents(!over, { forward: true })` for desktop click-through while staying interactive over the pet, menu, and speech bubble. |
| **Bee Character** | Implemented | Uses `assets/models/bee.glb` with hovering bob, high-speed wing flapping (`FLAP_SPEED = 42`), antennae/leg motion, leaning/climb pitch, and `FaceDisplay` pixel expressions. |
| **Axolotl Character** | Implemented | Uses `assets/models/axolotl.glb` with tail sweep, paddling/head easing, gill flutter, and state aliasing (`wave` maps to `happy` hop). |
| **Character Selection** | Implemented | Switch between Bee and Axolotl via the Dashboard (**Appearance → Companion Mob**) or right-click menu (**Switch mob**). GPU resources of the previous mob are disposed cleanly. |
| **Companion Size Controls** | Implemented | Fixed constant pixel scale across the entire screen regardless of X/Y position: **Tiny** (`64 px`), **Small** (`100 px`), **Medium** (`140 px`), **Large** (`190 px`). |
| **Movement & Behaviour** | Implemented | State machine (`src/animation/StateMachine.js`, `src/character/states.js`) with autonomous wandering, idle fidgets, gaze tracking, petting/dance reactions, drag-and-drop/throw physics, and idle sleep via `powerMonitor.getSystemIdleTime()`. |
| **Animation System** | Implemented | Separates positional movement from visual animation (`src/character/Character.js`). When Chat, Screen Scan, or the right-click menu is open, exact screen position freezes while wings continue flapping and gentle breathing/bobbing continues in place. Manual actions (`Wave`, `Dance`, `Wake`, `Idle`) can run from the Dashboard even while dashboard-paused. |
| **Right-Click & System Tray Menu** | Implemented | Right-click menu (`src/interaction/MobMenu.js`): **Screen Scan & Observe**, **Chat**, **Switch mob**, **Open Dashboard**. System tray menu (`electron/main.js`) adds sleep/wake, dance, wave, wandering toggle, mob selector, size selector, idle sleep timer, open at login, and quit. |

### Dashboard (`assistant.html`)

- **Overview:** Displays active companion, active AI provider/model, live Ollama health indicator, interactive 3D snapshot (`PetPreview3D.js`), movement status, RAM-only capture notice, and quick actions.
- **Appearance:** Live 3D GLB model preview (drag to rotate) alongside a production speech-bubble preview (`Response` / `Scanning` / `Error` tabs). Controls for companion mob, fixed size, auto-rotate preview, idle animation, wing/gill animation, animation speed (`0.5×`–`2.0×`), bubble density (`Compact`/`Expanded`), bubble width (`260–440 px`), font size (`11–16 px`), opacity (`72%–100%`), and preferred placement (`Auto`/`Left`/`Right`/`Top`). Includes unsaved-change bar and restore/save controls.
- **Movement:** Visual boundary indicator, **Wanders Around** toggle, **Movement Speed** (`0.5×`–`2.0×`), **Sleep When Idle** (`Never`, `2m`, `5m`, `15m`), and live **Quick Pet Actions** (`Wave`, `Dance`, `Wake`, `Idle`).
- **Screen Scan & AI:** Independent per-provider tabs (**OpenAI**, **Google Gemini**, **Anthropic Claude**, **Custom OpenAI-Compatible**, **Local AI — Ollama**) with model discovery, vision/connection testing, API key management, and response controls (**Response Length**, **Tone**, **Image Detail**).
- **Privacy:** Visual capture pipeline (`Capture → RAM Buffer → Active Provider → Discard`), **Confirm Before External Scan** toggle, **Open at Login** toggle, OS-encrypted credential store status, **Clear RAM Buffer**, and per-provider **Clear Key**.
- **Advanced:** **Reduce Motion** override, **Refresh Diagnostics** (app/Electron/Node versions, platform/arch, display metrics, live state, redacted provider status/usage), **Copy Snapshot**, **Inspect JSON** (redacted config export), and **Reset All**.

### AI Assistant, Chat & Screen Understanding

| Feature | Status | Details |
| :--- | :--- | :--- |
| **Unified Speech Bubble Chat** | Implemented | Compact (`368 px` default) and expandable (`min(580px, calc(100vw - 32px))`) dark charcoal/golden-amber interface attached to the companion with a dynamic comic pointer (`--tail-top` / `--tail-left`). |
| **Streaming & Markdown UI** | Implemented | Progressive token streaming (`scan:stream:stage`, `scan:stream:chunk`), dependency-free Markdown rendering, lightweight syntax-highlighted fenced code blocks, **Copy code**, **Copy**, **Regenerate**, **Stop**, **New chat**, and overflow menu (`⋯`). |
| **Composer & Focus Handling** | Implemented | Multiline auto-expanding `<textarea>` (`Enter` sends, `Shift+Enter` inserts newline, no resize handle). Calls `window:focusable(true)` on open and pointer press inside the bubble so typing works on Windows without permanently breaking overlay click-through when closed. |
| **Screen Scan & Observe** | Implemented | Triggered explicitly by the user via right-click menu, tray menu, Dashboard button, or the `↻` button inside Chat. Captures primary display via `desktopCapturer.getSources()` into RAM only, without hiding or resizing the companion window. |
| **Native Windows OCR** | Implemented | `electron/screenOcr.js` invokes `Windows.Media.Ocr.OcrEngine` via PowerShell using `InMemoryRandomAccessStream` (stdin/stdout, zero disk writes). Reconstructs row-aligned lines, classifies screen type (`coding_editor`, `browser_code_editor`, `terminal`, `error_dialog`, `browser`, `settings`, `document`, `general`), detects visible filenames/tabs, and flags candidate error lines. Falls back gracefully on non-Windows platforms or timeout (`4000 ms`). |
| **Fast / Detailed Analysis Modes** | Implemented | Switchable pill inside the bubble sub-bar and `⋯` menu (`fast` for crisp responses, `detailed` for deeper reasoning and full code explanations). |
| **In-Memory Conversation History** | Implemented (Session only) | Keeps up to `MAX_HISTORY_TURNS = 8` turns in main-process RAM (`memoryHistory`). Cleared on **New chat**, **Clear conversation**, capture reset, or app close. **Not persisted to disk.** |
| **Error Classification & Recovery** | Implemented | Provider HTTP/network/vision errors are classified in `electron/providers.js` with redacted diagnostic text (`sanitizeDiagnosticText`) and cancellation support via `AbortController`. |

### AI Provider Support

- **Local AI — Ollama (`ollama`):** Connects only to loopback hosts (`127.0.0.1`, `localhost`, `::1`). Discovers installed models, checks vision capability metadata, supports native vision inference testing, and runs locally without API keys.
- **OpenAI (`openai`):** Default endpoint `https://api.openai.com/v1/chat/completions`, supports model discovery, `imageDetail` (`auto`/`high`/`low`), and encrypted API key storage.
- **Google Gemini (`gemini`):** Native `generateContent` API (`https://generativelanguage.googleapis.com/v1beta`), model ID normalization, model discovery, and encrypted API key storage.
- **Anthropic Claude (`anthropic`):** Native Messages API (`https://api.anthropic.com/v1/messages`, default `apiVersion: 2023-06-01`), model discovery, and encrypted API key storage.
- **Custom OpenAI-Compatible API (`custom`):** Any user-supplied HTTPS endpoint (or HTTP loopback) compatible with the OpenAI Chat Completions format.

---

## Application Architecture

```mermaid
flowchart TB
  subgraph Main["Electron Main Process (electron/)"]
    EM["main.js<br/>Windows, Tray, Single-Instance, IPC"]
    ES["settings.js<br/>userData/settings.json"]
    SS["screenScan.js<br/>RAM Capture, History, safeStorage Keys"]
    SO["screenOcr.js<br/>Windows Runtime OCR (stdin/stdout)"]
    PR["providers.js<br/>Prompts, Validation, Redaction, Parsers"]
  end

  PL["preload.cjs<br/>contextBridge (mobHost, scanHost, dashboardHost)"]

  subgraph PetWin["Overlay Renderer (index.html)"]
    SM["src/main.js<br/>Loop, Placement, Sync"]
    ST["Stage.js &amp; Three.js"]
    CH["Character.js / Bee.js / Axolotl.js"]
    SB["SpeechBubble.js &amp; MobMenu.js"]
    PD["PointerDirector.js"]
  end

  subgraph DashWin["Dashboard Renderer (assistant.html)"]
    AJ["assistant.js"]
    PP["PetPreview3D.js"]
  end

  EM <--> ES
  EM <--> SS
  SS <--> SO
  SS <--> PR
  EM <--> PL
  PL <--> PetWin
  PL <--> DashWin
  SS -->|HTTPS / Loopback| AI["Ollama or External Vision APIs"]
```

### Key Architectural Layers

- **Main Process (`electron/`):** Manages window lifecycle, single-instance lock, system tray, idle monitoring (`15 s` poll interval), sanitized settings persistence, encrypted API keys (`safeStorage`), in-memory screenshots, OCR, provider HTTP calls, and streaming IPC events.
- **Preload Bridge (`electron/preload.cjs`):** Runs with `contextIsolation: true` and `sandbox: true`. Exposes three scoped APIs:
  - `window.mobHost` — settings, commands, pointer hit state, window focusability, state reporting, dashboard launch.
  - `window.scanHost` — provider config, API keys, Ollama checks, model discovery, tests, memory capture, streaming analysis, cancel/clear.
  - `window.dashboardHost` — companion state, manual actions, settings reset, diagnostics, scan trigger, close.
- **Overlay Renderer (`index.html` + `src/main.js`):** Hosts the Three.js stage, active mob rig, state machine, pointer hit-testing director, right-click menu, and attached speech bubble.
- **Dashboard Renderer (`assistant.html` + `src/assistant/`):** Independent configuration window sharing the same production GLB models via `PetPreview3D.js` and syncing live changes through Electron IPC.

---

## Technology Stack

| Technology | Version (`package.json`) | Purpose |
| :--- | :--- | :--- |
| **Electron** | `^39.8.10` (devDependency) | Desktop shell, transparent overlay window, Dashboard window, system tray, `desktopCapturer`, `safeStorage`, `powerMonitor`, IPC. |
| **Three.js** | `^0.186.1` (dependency) | 3D WebGL rendering for Bee/Axolotl GLB rigs, animations, lighting, and Dashboard 3D previews. |
| **Vite** | `^6.4.4` (devDependency) | Multi-entry bundling (`index.html`, `assistant.html`) targeting `chrome130` with dev server on `localhost:5173`. |
| **Windows Runtime OCR** | OS built-in | `Windows.Media.Ocr.OcrEngine` invoked via PowerShell for in-memory text extraction on Windows (`win32`). |
| **Ollama** | External local service | Optional local LLM/VLM runtime at `http://127.0.0.1:11434`. |

---

## Screenshots & Visual Documentation

No screenshot image files are committed to this repository yet. Add captured images under a `docs/screenshots/` folder and replace the placeholders below:

- **Main Desktop Companion:** *(Placeholder — floating Bee hovering over Windows desktop)*
- **Dashboard Overview:** *(Placeholder — Overview page with 3D snapshot and provider readiness strip)*
- **Appearance Settings:** *(Placeholder — live 3D GLB preview and speech bubble preview)*
- **Movement Settings:** *(Placeholder — speed, auto-walk, idle sleep, and quick pet actions)*
- **AI Assistant Chat:** *(Placeholder — attached Bee speech bubble with streaming Markdown and code block)*
- **Screen Scan & Observe:** *(Placeholder — coding screen analysis inside expanded speech bubble)*
- **Character Selection:** *(Placeholder — Bee vs. Axolotl 3D companion switch)*

---

## Installation Guide (Windows)

### Prerequisites

- **Windows 10 or Windows 11** (64-bit)
- **Node.js** (LTS recommended; tested with Node 24 in development)
- **Git**

### Setup & Launch

1. Clone the repository:

```powershell
git clone https://github.com/nallurisukumar7477-sudo/Minecraft-Bee-Companion.git
cd Minecraft-Bee-Companion
```

2. Install dependencies:

```powershell
npm install
```

3. Build and launch the desktop application:

```powershell
npm start
```

### Available `package.json` Scripts

| Command | Underlying Script | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `node scripts/launch.mjs --dev` | Starts the Vite dev server on `http://localhost:5173` and launches Electron pointing at it. |
| `npm run build` | `vite build` | Builds `index.html` and `assistant.html` into `dist/`. |
| `npm start` | `npm run build && node scripts/launch.mjs` | Runs a production Vite build and launches Electron against `dist/`. |
| `npm run icons` | `node scripts/make-icons.mjs` | Regenerates tray icon assets (`assets/trayTemplate.png`, `assets/trayTemplate@2x.png`). |

---

## AI Configuration Guide

### Local AI — Ollama (Recommended for Privacy)

1. Install Ollama from [https://ollama.com](https://ollama.com) and confirm it is running locally on `http://127.0.0.1:11434`.
2. Pull a vision-capable model, for example:

```powershell
ollama pull qwen3-vl:4b-instruct
```

3. Verify installed models in PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:11434/api/tags
```

4. Open the companion **Dashboard → Screen Scan & AI → Local AI — Ollama**.
5. Keep the endpoint on a local loopback address (`http://127.0.0.1:11434`), discover installed models, select a vision-capable model, run the connection/vision test, and click **Save & Activate**.

**Notes & Limitations:**
- Text-only local models cannot interpret screenshots even if they work for plain text chat.
- Local inference speed depends on CPU/GPU/VRAM hardware; larger vision models take longer to produce the first token.
- Ollama endpoints are restricted to loopback addresses (`127.0.0.1`, `localhost`, `::1`).

### External AI Providers

Open **Dashboard → Screen Scan & AI**, pick a provider tab, and configure it independently:

- **OpenAI:** `https://api.openai.com/v1/chat/completions` + API key + vision-capable model.
- **Google Gemini:** `https://generativelanguage.googleapis.com/v1beta` + API key + vision-capable model.
- **Anthropic Claude:** `https://api.anthropic.com/v1/messages` + API key + `apiVersion` (`2023-06-01`) + Claude vision model.
- **Custom OpenAI-Compatible:** Any HTTPS endpoint matching the OpenAI Chat Completions schema (HTTP is permitted only for loopback).

API keys are encrypted with Electron `safeStorage` and stored in `userData/scan-api-keys.bin`. Never commit API keys, `.env` files, or credentials to Git.

---

## Configuration & Customization

Settings are stored locally as JSON at Electron's `app.getPath('userData')/settings.json` (on Windows, typically `%APPDATA%\minecraft_pet_v2\settings.json`). Defaults are defined in `electron/settings.js`:

| Key | Default | Range / Options |
| :--- | :--- | :--- |
| `mob` | `'bee'` | `'bee'`, `'axolotl'` |
| `petSize` | `140` | `64` (tiny), `100` (small), `140` (medium), `190` (large) |
| `autoWalk` | `true` | `true`, `false` |
| `walkSpeed` | `1` | `0.5` – `2.0` |
| `idleSleepMin` | `5` | `0` (Never), `2`, `5`, `15` (minutes) |
| `openAtLogin` | `false` | `true`, `false` |
| `idleAnimation` | `true` | `true`, `false` |
| `wingAnimation` | `true` | `true`, `false` |
| `animSpeed` | `1` | `0.5` – `2.0` |
| `bubbleSize` | `'compact'` | `'compact'`, `'expanded'` |
| `bubbleWidth` | `320` | `260` – `440` px (sanitized in `electron/settings.js`) |
| `bubbleFontSize` | `13` | `11` – `16` px |
| `bubbleOpacity` | `0.94` | `0.72` – `1.0` |
| `bubblePlacement` | `'auto'` | `'auto'`, `'left'`, `'right'`, `'top'` |
| `activeProvider` | `'ollama'` | `'ollama'`, `'openai'`, `'gemini'`, `'anthropic'`, `'custom'` |
| `requireApiConsent` | `true` | `true`, `false` |
| `responseStyle` | `'concise'` | `'concise'`, `'balanced'`, `'detailed'` |
| `explanationTone` | `'beginner'` | `'beginner'`, `'technical'`, `'step-by-step'` |
| `imageDetail` | `'auto'` | `'auto'`, `'high'`, `'low'` |

---

## Privacy & Security

- **User-Triggered Screen Capture:** Screenshots are captured only when the user explicitly triggers Screen Scan & Observe (or clicks `↻` inside Chat). There is no background screen recording.
- **RAM-Only Handling:** Captured PNG buffers remain in main-process memory (`memoryCapture`) and are cleared via `clearMemoryCapture()` when discarded, reset, or when the app exits. Native Windows OCR reads image bytes over stdin/stdout without writing files to disk.
- **Local-First & External Consent:** Local Ollama mode rejects non-loopback URLs. External providers require HTTPS (except loopback), and `requireApiConsent` (enabled by default) prompts for confirmation before sending a screenshot to a cloud API.
- **Credential Protection:** API keys are stored only when `safeStorage.isEncryptionAvailable()` is true (`userData/scan-api-keys.bin`, mode `0o600`). Diagnostic strings pass through `sanitizeDiagnosticText()` to redact common key patterns (`AIza...`, `sk-...`, `Bearer ...`, `?key=...`).
- **Electron Hardening:** Both the overlay and Dashboard windows use `contextIsolation: true`, `sandbox: true`, and a narrow `contextBridge` preload API (`electron/preload.cjs`). `assistant.html` defines a strict Content Security Policy.
- **Limitations:** No desktop software can guarantee absolute security. If you send screenshots to an external AI provider, that data is governed by the provider's privacy policy and terms.

---

## Troubleshooting

- **Application does not start / build errors:** Ensure Node.js is installed, delete `node_modules` only if corrupted, run `npm install`, then `npm start`.
- **Vite dev server fails (`npm run dev`):** Port `5173` must be free (`--strictPort` is enabled in `scripts/launch.mjs`). Close any process using port `5173` and retry.
- **Ollama not detected:** Confirm the Ollama desktop app or service is running, verify `http://127.0.0.1:11434/api/tags` responds in PowerShell, and ensure the configured URL uses a loopback host (`127.0.0.1`, `localhost`, or `::1`).
- **No models listed:** Run `ollama list` in PowerShell to confirm at least one model is downloaded, then click refresh/discover in **Dashboard → Screen Scan & AI**.
- **Vision request fails or times out:** Verify the selected model supports vision (not text-only), ensure enough free RAM/VRAM is available, and retry with **Fast** mode.
- **API authentication errors:** Re-enter the API key in **Dashboard → Screen Scan & AI**, verify the endpoint uses HTTPS, and confirm the model name matches an active model on that provider account.
- **Screen Scan returns empty:** Check OS screen-recording permissions if applicable and verify a primary display is active.
- **Cannot click or type in Chat:** Click directly inside the speech bubble composer; closing and reopening Chat resets focusability. Confirm you are running the latest `npm run build` / `npm start` output.
- **Dashboard does not open:** Right-click the companion or system tray icon and choose **Open Dashboard**.

---

## Development Guide

### Folder Structure

```text
Minecraft-Bee-Companion/
├── assets/
│   ├── models/
│   │   ├── axolotl.glb
│   │   └── bee.glb
│   ├── trayTemplate.png
│   └── trayTemplate@2x.png
├── electron/
│   ├── main.js          # App lifecycle, windows, tray, IPC handlers
│   ├── preload.cjs      # Sandboxed contextBridge APIs
│   ├── providers.js     # Provider metadata, prompts, URL validation, error helpers
│   ├── screenOcr.js     # Native Windows Runtime OCR (in-memory stdin/stdout)
│   ├── screenScan.js    # RAM screen capture, Ollama discovery/tests, safeStorage keys
│   └── settings.js      # userData/settings.json loader, sanitizer, saver
├── scripts/
│   ├── launch.mjs       # Dev & production Electron launcher
│   └── make-icons.mjs   # Tray template icon generator
├── src/
│   ├── animation/       # Pose.js, StateMachine.js
│   ├── assistant/       # assistant.js, assistant.css, PetPreview3D.js
│   ├── axolotl/         # Axolotl.js, AxolotlFace.js, AxolotlRig.js
│   ├── bee/             # Bee.js, BeeRig.js, face/
│   ├── character/       # Character.js, Emotes.js, Locomotion.js, Personality.js, states.js
│   ├── core/            # Loop.js, ScreenSpace.js, Settings.js, Stage.js
│   ├── interaction/     # MobMenu.js, PointerDirector.js, SpeechBubble.js
│   ├── mobs/            # index.js
│   └── main.js          # Overlay renderer entry point
├── assistant.html       # Independent Dashboard window entry
├── index.html           # Transparent desktop overlay entry
├── vite.config.js       # Multi-entry Vite configuration
├── package.json
├── package-lock.json
├── LICENSE              # MIT License (original copyright preserved)
└── README.md
```

### Workflow & Validation

- **Development with hot reload:** `npm run dev`
- **Production build check:** `npm run build`
- **Full local run:** `npm start`
- **Syntax checks:** Run `node --check <file>` on modified `.js` / `.mjs` modules before building.
- **Automated tests:** No dedicated unit test runner or installer packaging script is currently configured in `package.json`.

---

## Project Roadmap

### Completed (Verified in Code)
- Transparent always-on-top Bee and Axolotl 3D desktop companions
- Constant-scale sizing (`64–190 px`), wandering, idle sleep, drag/drop, petting, and dance/wave actions
- Independent Dashboard window with real 3D GLB previews (`PetPreview3D.js`)
- Local Ollama integration with loopback enforcement, model discovery, and vision testing
- Multi-provider external AI support (OpenAI, Gemini, Anthropic, Custom OpenAI-compatible)
- OS-encrypted per-provider API key storage (`safeStorage`) and external scan consent gate
- Unified attached speech bubble for Chat & Screen Scan with streaming Markdown, code highlighting, Copy, Copy Code, Regenerate, and Compact/Expanded modes
- In-memory native Windows Runtime OCR with layout classification

### Current Focus & Known Gaps
- Ongoing live GUI verification and polish for speech bubble interactions across DPI/scaling setups
- Improving OCR accuracy on noisy dark-theme code editors

### Planned (Not Yet Implemented)
- Packaged Windows installer / release binaries (`.exe` / NSIS)
- Optional persistent chat history with explicit user opt-in
- Automated test suite for provider parsing, OCR grouping, and UI layout checks
- Expanded character roster and customizable themes

---

## Version History

- **`0.2.0` (Current source version in `package.json`):** Desktop companion with Bee & Axolotl 3D rigs, independent Dashboard with live 3D previews, unified Chat & Screen Scan speech bubble, Ollama and external AI provider integrations, native Windows in-memory OCR, and `safeStorage` credential protection.
- No pre-built installer or tagged release binary is published in this repository yet.

---

## Contributing Guidelines

1. Fork the repository on GitHub.
2. Clone your fork and install dependencies (`npm install`).
3. Create a focused feature branch: `git checkout -b feature/your-change`.
4. Keep changes minimal, preserve existing architecture and security boundaries, and verify with `npm run build`.
5. Submit a pull request describing the change, how it was tested, and any remaining limitations.
6. For bugs or feature proposals, open an issue in the repository with your Windows version, Node version, and reproduction steps.

---

## Credits, Copyright & Licensing

- **Project Maintainer & Developer:** N. Sukumar (`nallurisukumar7477-sudo`)
- **Upstream Base Project:** Based on [minecraft_pet_v2](https://github.com/gprem09/minecraft_pet_v2) (`Copyright (c) 2026 Wall-Bot contributors`).
- **License:** Distributed under the **MIT License**. The original `LICENSE` file and copyright notice are preserved unchanged.
- **Attribution Notice:** This repository combines inherited MIT-licensed foundation code (`minecraft_pet_v2` / Wall-Bot contributors) with independent development and maintenance by N. Sukumar (including the integrated Dashboard, 3D preview pipeline, multi-provider AI integrations, OS-encrypted credential storage, native Windows OCR pipeline, unified Chat & Screen Scan speech bubble, and related refinements). Third-party libraries (`three`, `electron`, `vite`) remain governed by their respective licenses.

---

## Disclaimer

Minecraft Bee Companion is an independent, fan-made desktop application. It is **not** affiliated with, endorsed by, sponsored by, or officially connected to Mojang Studios, Microsoft, or Minecraft. All game-related names and character concepts belong to their respective owners.

---

**Minecraft Bee Companion**  
Developed and maintained by **N. Sukumar**.
