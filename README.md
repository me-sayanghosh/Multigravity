# Multi-Gravity

Parallel multi-account AI agent command center built on top of the Google Antigravity CLI (`agy`), combining an isolated Electron desktop workspace manager, a blind zero-knowledge WebSocket/Web Push relay server, shared WebCrypto E2EE primitives, and an offline-capable mobile PWA companion.

---

## Table of Contents

- [Core Capabilities](#core-capabilities)
- [Architecture & Monorepo Structure](#architecture--monorepo-structure)
- [SQLite Data Model (Migrations 001–006)](#sqlite-data-model-migrations-001006)
- [Prerequisites & Engine Compatibility](#prerequisites--engine-compatibility)
- [Quick Start (Local Development)](#quick-start-local-development)
- [Usage Highlights & Keyboard Shortcuts](#usage-highlights--keyboard-shortcuts)
- [Security & Cryptographic Design](#security--cryptographic-design)
- [Troubleshooting & Engine Auth Notes](#troubleshooting--engine-auth-notes)
- [Environment Variables Reference](#environment-variables-reference)
- [Scripts, Testing & Packaging](#scripts-testing--packaging)
- [Relay Hosting (Docker / Fly.io / Cloud Run)](#relay-hosting-docker--flyio--cloud-run)
- [Documentation Index](#documentation-index)

---

## Core Capabilities

- **Parallel Multi-Account Isolation (Up to 6 Accounts):** Each Google AI Pro / Antigravity account runs in an isolated `0700` profile directory (`HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`) managed by `ProfileDirectoryManager`. Multi-Gravity never extracts, caches, or shares OAuth tokens or passwords across accounts.
- **3-Level Account → Project Folders → Sessions Hierarchy:** Each signed-in email account in the sidebar (`AccountRail`) displays a distinct user avatar badge and persists its own connected desktop project folders in SQLite (`account_projects`). Folder-scoped tasks (`Task.projectFolder`) nest directly under their connected project folder (with a `General` group for unfoldered chats), live running/approval status dots, per-folder `+ New conversation`, `Disconnect`, and cross-level search.
- **Rich Chat Canvas, Inline Diffs & Antigravity Composer:** `MessageStream` renders sanitized Markdown (headings, nested sub-bullets, tables, blockquotes, fenced code blocks with copy actions, periwinkle file pills with path tooltips, user attachment chips & inline image thumbnails, and collapsible tool disclosures) with inline `ChangeSet` diff summaries inside turns and <100ms virtualization across 6 parallel streams. `TaskView` mirrors the Antigravity input composer with a top `AttachmentPreviewStrip` (52×52 screenshot thumbnails with lightbox preview, file/folder chips, and inner divider), `+` context menu (`ComposerPlusMenu`), cascading `Model` → `Thinking effort` (`Low | Medium | High | Extra High`) menu with `View Usage`, `Local Permissions` (`Request Review | Default | Auto | Turbo`), drag-and-drop (files, screenshots, folders), clipboard paste (screenshots, files, any text including >12KB snippet chips), `@` file mentions, `/` slash actions, voice dictation, and circular Send control.
- **Git Worktree Branch Isolation:** Editable folders attached to a task run on dedicated Git worktree branches (`GitWorktreeManager`, `worktree-apply.ts`) with safe staged-patch rollback on error and conflict detection (`WorktreeApplyConflictError`), preventing parallel agents from overwriting each other or corrupting your base checkout.
- **Embedded Offline Monaco Diff & Code Editors:** Review changes side-by-side or inline (`DiffReview`), approve & apply worktree patches back to the target repository, request changes with review feedback, or inspect and edit worktree files directly in tabs (`WorkspaceCodeEditor`) using bundled Monaco workers with zero external CDN requests.
- **Per-Account FIFO Task Queues & Workspace Presets:** Enqueue follow-up prompts (`AccountTaskQueueService`) persisted in SQLite (`node:sqlite`), reorder/remove queued tasks, and save multi-account folder + model + effort layouts (`WorkspacePresetsPanel`) to launch parallel workspaces in one click.
- **Context Compaction, Usage Metering & Secret-Redacted Exports:** Track token consumption per task/account (`TokenMeterService`), compact long transcripts safely (`ChatCompactionService`), and export Markdown/JSON transcripts with diffs and secret redaction (`TaskExporter`, `RedactedLogger`).
- **Zero-Knowledge Remote Companion (`apps/relay` + `apps/pwa`):**
  - Desktop `RemoteBridge` opens outbound-only WebSockets (`wss://`) to the blind relay — zero public listening ports by default — or an opt-in RFC1918 / Tailscale (`100.64.0.0/10` / `*.ts.net`) / loopback `DirectPrivateTransport`.
  - QR pairing transmits ECDH keys strictly in the URL `#fragment`, authenticated with `Ed25519` single-use tickets.
  - Mobile PWA guards local keys behind WebAuthn Passkeys or a salted SHA-256 PIN (`PwaAuthManager`) with automatic idle lock, visibility re-checks, configurable session TTL, and Web Push notification deep links back to the exact account/task/review tab.

---

## Architecture & Monorepo Structure

```text
┌──────────────────────────────────┐       wss:// (outbound only)       ┌─────────────────────────────┐
│   @multigravity/desktop          │ ─────────────────────────────────► │   @multigravity/relay       │
│   Electron 36.9.5 + React 19     │ ◄───────────────────────────────── │   Zero-Knowledge WS + Push  │
│   - AppCore + node:sqlite        │      AES-256-GCM (mg-e2ee-v1)      │   - Blind frame router      │
│   - ProfileDirectoryManager      │                                    │   - Rate limit + abuse guard│
│   - GitWorktreeManager           │       wss:// (outbound only)       │   - VAPID Web Push dispatcher│
│   - AgyCliAdapter (ACP/JSON)     │ ◄───────────────────────────────── │   - /healthz & /push/*      │
│   - RemoteBridge / DirectTransp. │ ─────────────────────────────────► └─────────────────────────────┘
└──────────────────────────────────┘                                                   ▲
                 │                                                                     │
                 │ Optional Private WireGuard / Tailscale Direct Link                  │
                 ▼                                                                     │
┌──────────────────────────────────┐                                                   │
│   @multigravity/pwa              │ ──────────────────────────────────────────────────┘
│   Vite + React 19 Companion      │
│   - QR #fragment pairing         │       Shared Workspace Packages:
│   - Passkey / PIN AuthGate       │       - @multigravity/shared (domain types, IPC, models)
│   - Live logs, approvals, diffs  │       - @multigravity/crypto (X25519, Ed25519, HKDF, AES-GCM, ReplayWindow)
└──────────────────────────────────┘
```

### Repository Layout

| Path                                   | Package / Purpose                                                                                                                                                                                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/shared`](packages/shared)   | `@multigravity/shared` — Domain entities (`Account`, `AccountProject`, `Task`, `Message`, `ChangeSet`, `WorkspacePreset`, etc.), `AppEvent` union, `IPC_CHANNELS`, `MultiGravityBridge` interface, and model catalog definitions.                                       |
| [`packages/crypto`](packages/crypto)   | `@multigravity/crypto` — WebCrypto `mg-e2ee-v1` E2EE suite (`X25519` ECDH, `Ed25519` pairing signatures, `HKDF-SHA256` directional key derivation, `AES-256-GCM` AEAD, 64-slot `ReplayWindow`, relay TLS validation in `parsePairingUrl`).                              |
| [`apps/desktop`](apps/desktop)         | `@multigravity/desktop` — Electron main/preload/renderer application: `AppCore`, SQLite migrations/repositories, `AgyCliAdapter` / `MockEngineAdapter`, `EngineProcessSupervisor`, `GitWorktreeManager`, `RemoteBridge`, `DirectPrivateTransport`, and React UI.        |
| [`apps/relay`](apps/relay)             | `@multigravity/relay` — Stateless blind WebSocket relay server (`RelayServer`) + `web-push` VAPID dispatcher (`PushService`), with `Dockerfile`, `fly.toml`, and `cloudrun.yaml`.                                                                                       |
| [`apps/pwa`](apps/pwa)                 | `@multigravity/pwa` — Installable offline-capable mobile web companion with IndexedDB/storage pairing persistence, `AuthGateScreen` (PIN/Passkey), `PwaRelayClient`, Service Worker (`public/sw.js`) Web Push + focus routing, live stream, approvals, and diff review. |
| [`apps/desktop/e2e`](apps/desktop/e2e) | Playwright Electron end-to-end suite (`fr1-fr9.spec.ts`).                                                                                                                                                                                                               |
| [`tests`](tests)                       | Cross-workspace security audit (`security-audit-p1.test.ts`), Desktop↔Relay↔PWA E2E (`remote-e2e.test.ts`), and final NFR benchmarks (`benchmarks-final.test.ts`).                                                                                                      |
| [`scripts`](scripts)                   | CLI protocol spikes (`spike-*.mjs`), dual-profile login verification (`verify-dual-login.mjs`), and packaged macOS Finder-env smoke check (`smoke-packaged-mac.mjs`).                                                                                                   |
| [`docs`](docs)                         | Architecture specs, security audits, user guide, benchmark reports, PRD traceability, and release gate reports.                                                                                                                                                         |

---

## SQLite Data Model (Migrations 001–007)

State is stored locally via `node:sqlite` (`multigravity.sqlite`) with foreign-key cascading deletes from `accounts`:

| Migration | Table / Change                                                                                       | Purpose                                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `001`     | `accounts`, `tasks`, `workspace_roots`, `messages`, `change_sets`, `usage_records`, `paired_devices` | Core entities for multi-account state, task runs, per-task workspace roots/worktrees, stream history, diffs, metering, and paired devices.       |
| `002`     | `app_settings`                                                                                       | Persisted desktop settings (`keepAwake`, `customAgyPath`, `trustedFolders`, `remoteRelayUrl`, `remoteDirectHost`, `permissionMode`).             |
| `003`     | `task_queue`                                                                                         | Per-account FIFO queued prompts with model, effort, and folder snapshot metadata.                                                                |
| `004`     | `paired_devices` metadata columns                                                                    | Adds `signing_key`, `session_ttl_ms`, and `push_subscription_json`.                                                                              |
| `005`     | `workspace_presets`                                                                                  | Saved multi-account workspace presets (`WorkspacePresetSlot[]`).                                                                                 |
| `006`     | `account_projects`, `tasks.project_folder`                                                           | Per-account connected project folders (`UNIQUE(account_id, folder_path)`), indexed task grouping, and automatic backfill from `workspace_roots`. |
| `007`     | `tasks.permission_mode`                                                                              | Per-task `LocalPermissionMode` (`request_review`, `default`, `auto`, `turbo`) with `'default'` backfill.                                         |

---

## Prerequisites & Engine Compatibility

- **Node.js:** `>= 20.0.0` (CI and local verification run on Node `22`)
- **Git:** Required for isolated task worktrees (`simple-git`)
- **Google Antigravity CLI (`agy`):**
  - Pinned configuration in [`docs/ENGINE_PIN.json`](docs/ENGINE_PIN.json): `agy` version `1.5.19`, supported SemVer range `>=1.5.19 <2.0.0` (`--disable-telemetry`).
  - Installed by default at `~/.local/bin/agy` or on `PATH` (with an optional custom binary override configurable inside **Accounts & Settings**).

---

## Quick Start (Local Development)

Install dependencies and build `@multigravity/shared` + `@multigravity/crypto` (and the remaining workspaces) before launching:

```bash
npm install
npm run build --workspace=@multigravity/shared
npm run build
```

### 1. Run the Desktop App (Native Electron — No Localhost Browser)

```bash
npm start
```

Or run in watch mode (rebuilds local `dist/` and `dist-electron/` bundles and restarts Electron without opening any `localhost` HTTP server):

```bash
npm run dev --workspace=@multigravity/desktop
```

Package cross-platform native installers:

```bash
npm run pack:mac    # macOS .dmg & Multi-Gravity.app
npm run pack:win    # Windows NSIS .exe installer
npm run pack:linux  # Linux AppImage & .deb
```

### 2. Run the Blind Relay & Mobile PWA Locally

```bash
# Terminal 1: Start blind relay (default port 8787, health endpoint at /healthz)
PORT=8787 HOST=127.0.0.1 node apps/relay/dist/index.js

# Terminal 2: Start mobile PWA dev server (http://localhost:5174)
npm run dev --workspace=@multigravity/pwa
```

> **Note on pairing URLs:** Production pairing requires `wss://` relay endpoints. For local development only, `ws://` is permitted strictly for loopback (`127.0.0.1`, `localhost`, `::1`), RFC1918 private LAN IPs, Tailscale CGNAT (`100.64.0.0/10`), and `*.ts.net` hosts (`validateRelayEndpointUrl` in [`packages/crypto/src/pairing.ts`](packages/crypto/src/pairing.ts)).

---

## Usage Highlights & Keyboard Shortcuts

- **Per-Account Connected Project Folders:** Click the `+ Connect folder` icon on any email account row (or attach a folder in the composer) to open the folder picker, verify trust via `WorkspaceTrustDialog`, and persist the folder under that account (`account_projects`). Clicking a folder selects that workspace context (`Account / ProjectFolder / Task` top breadcrumb); clicking its `+` button starts a new conversation auto-scoped to that folder. Disconnecting a folder unlinks it cleanly while keeping historical transcripts intact under `General`.
- **New Task Draft Mode & Cross-Level Filter:** Click `+ New Conversation` or `+ New Task` to clear the active selection cleanly (`activeTaskByAccount[accountId] = null`) and compose a new folder-scoped or general prompt without background `task:updated` events hijacking focus. Use the sidebar filter icon to search simultaneously across account emails, project folder names, and conversation titles.
- **Workspace Trust & Ignores:** Attaching folders triggers `WorkspaceTrustDialog` with file/byte statistics from `scanFolderStats`; `.gitignore`, `node_modules`, `dist`, `build`, and `.git` are handled alongside per-folder custom ignore patterns.
- **Approval Controls & Remote Confirmation:** Risky local actions pause in `ApprovalPromptBanner` with editable command support (`y` approve, `n` deny). Remote destructive prompts (`rm -rf`, `sudo`, `mkfs`, `dd if=`, `git push --force`, `DROP TABLE/DATABASE`, sensitive system/SSH paths) trigger a native confirmation dialog on the desktop host (`confirmRemoteCommand` in [`apps/desktop/electron/main.ts`](apps/desktop/electron/main.ts)).
- **Persistent Remote Configuration:** Configured `remoteRelayUrl` and `remoteDirectHost` settings persist across desktop restarts and reconnect automatically via `AppCore.restoreRemoteConnections()`.

### Global Keyboard Shortcuts (`⌘/Ctrl + /`)

Background shortcuts are automatically suppressed whenever a modal overlay (`ShortcutHelpModal`, `WorkspaceTrustDialog`, or `EngineCompatibilityModal`) is open; pressing `Escape` closes active overlays or returns to the task view.

| Shortcut             | Action                                                                         |
| -------------------- | ------------------------------------------------------------------------------ |
| `⌘/Ctrl + 1..6`      | Switch to Account 1–6                                                          |
| `↑ / ↓ / Home / End` | Navigate accounts, connected project folders, and sessions in the sidebar rail |
| `⌘/Ctrl + Shift + O` | Open 6-account **Overview** screen                                             |
| `⌘/Ctrl + ,`         | Open **Accounts & Settings**                                                   |
| `⌘/Ctrl + D`         | Open **Diff Review** for active task                                           |
| `⌘/Ctrl + /`         | Toggle keyboard shortcuts help modal                                           |
| `y / n`              | Approve or deny first pending approval (outside editable inputs)               |
| `Esc`                | Close active modal or return to active task screen                             |

---

## Security & Cryptographic Design

- **Electron Hardening:** BrowserWindows run with `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, strict typed `contextBridge` exposure (`apps/desktop/electron/preload.ts`), and local bundled Monaco workers (zero CDN loads).
- **IPC Boundary Integrity:** IPC handlers in [`apps/desktop/electron/ipc-handlers.ts`](apps/desktop/electron/ipc-handlers.ts) validate inputs at the boundary (`assertNonEmptyString`, `assertPositiveNumber`, `VALID_REVIEW_DECISIONS`), log structured errors via `core.logger`, format merge conflicts (`WorktreeApplyConflictError`), and preserve Electron's rejected-promise IPC contract.
- **End-to-End Encryption (`mg-e2ee-v1`):**
  - `X25519` ECDH key exchange + `HKDF-SHA256` deriving independent `d2mKey` and `m2dKey` AES-256-GCM keys bound by canonical AAD (`mg-e2ee-v1|roomId|fromDeviceId|toDeviceId|direction|seq`).
  - `Ed25519` signed pairing proof verified against single-use expiring `pairToken` tickets.
  - Both desktop [`RemoteBridge`](apps/desktop/electron/core/remote-bridge.ts) and mobile [`PwaRelayClient`](apps/pwa/src/lib/relayClient.ts) verify sender, direction, and AES-GCM authentication tags **before** updating `ReplayWindow(64)` — blocking unauthenticated replay-window sequence poisoning.
- **Least-Privilege Remote Policy:** `ALLOWED_REMOTE_ACTIONS` is exposed as a frozen immutable `ReadonlySet<string>`. Account additions/removals/reauth, arbitrary out-of-root directory reads, device pairing/revocation, security settings edits, and approval bypassing are blocked on the desktop bridge (`FORBIDDEN_REMOTE_ACTION`, `FORBIDDEN_OUT_OF_ROOT`).
- **Secret Redaction:** `redactSecrets()` scrubs Google OAuth tokens (`ya29.*`), API keys (`AIza*`, `sk-*`), bearer headers, and credentials across logs, diagnostic bundles, exports, remote snapshots, and broadcast app events.

---

## Troubleshooting & Engine Auth Notes

- **macOS `Keychain Not Found` Dialog (`"A keychain cannot be found to store 'antigravity'"`):** Because Multi-Gravity isolates `HOME` per account (`profiles/<accountId>`) so multiple Google accounts do not overwrite each other, Apple Keychain may show this prompt during initial sign-in or when a newly spawned `agy acp` process refreshes an expired ~1-hour OAuth token. Click **Cancel** (never **Reset To Defaults**) — `agy` falls back cleanly after its 5s keyring timeout to isolated file-based token storage (`<profileFolder>/.gemini/antigravity-cli/antigravity-oauth-token`) and continues the session normally.
- **Engine Binary Not Found on macOS GUI Launch:** Packaged Finder apps receive a minimal `PATH`. `getCandidateAgyPaths()` / `locateAgyBinary()` automatically checks `AGY_BIN`, user settings `customAgyPath`, `~/.local/bin/agy`, `~/.npm-global/bin/agy`, `/opt/homebrew/bin/agy`, `/usr/local/bin/agy`, `/opt/local/bin/agy`, and `/usr/bin/agy` (plus Windows `%LOCALAPPDATA%` / `%APPDATA%` / `Program Files` locations).
- **Linux Keyring Diagnostics:** Diagnostic exports (`exportDiagnosticBundle()`) include `linuxEnvironment` checks for D-Bus sessions and `gnome-keyring` / `kwallet` / `secret-tool`.
- **`No handler registered for 'mg:...'` After Updates:** Occurs when a hot-reloaded renderer window talks to an older Electron main process kept open in memory. Restart `npm run dev --workspace=@multigravity/desktop` (or rebuild packaged binaries with `npm run pack:dir --workspace=@multigravity/desktop`).
- **Folder Scanning Thresholds & Non-Git Folders:** `scanFolderStats` warns only above `500 MB` or `25,000` files (`DEFAULT_MAX_BYTES_WARN` / `DEFAULT_MAX_FILES_WARN`), automatically ignores common cache directories (`.next`, `.turbo`, `.venv`, `target`, etc.) and symlinks, allows dismissing any large-folder banner, and falls back to opening non-git or worktree-restricted folders directly without blocking.

---

## Environment Variables Reference

| Variable                                                                             | Component            | Purpose                                                                                                  |
| ------------------------------------------------------------------------------------ | -------------------- | -------------------------------------------------------------------------------------------------------- |
| `MG_DATA_DIR`                                                                        | Desktop              | Overrides SQLite, worktrees, logs, and profile storage root (defaults to `app.getPath('userData')`).     |
| `MG_HEADLESS`                                                                        | Desktop              | Suppresses showing the Electron window and auto-restoring remote connections (used in headless tests).   |
| `MG_LOAD_FILE`                                                                       | Desktop              | Loads built `apps/desktop/dist/index.html` instead of `VITE_DEV_SERVER_URL`.                             |
| `VITE_DEV_SERVER_URL`                                                                | Desktop              | Dev renderer URL override when running unpackaged (defaults to `http://localhost:5173`).                 |
| `MG_SMOKE_BOOT` / `MG_SMOKE_OUT`                                                     | Desktop              | Boots app, records timing/boot health JSON to `MG_SMOKE_OUT`, and exits `0`.                             |
| `MG_E2E_MOCK` / `MG_E2E_PERMISSION` / `MG_E2E_PICKED_FOLDER` / `MG_E2E_PICKED_FILES` | Desktop (unpackaged) | Enables `MockEngineAdapter`, permission gating, and mocked folder/file pickers for Playwright E2E tests. |
| `PORT` / `HOST`                                                                      | Relay                | HTTP/WebSocket bind port (default `8787`) and host (default `0.0.0.0`).                                  |
| `SKIP_NOTARIZE` / `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`       | Release              | Controls macOS notarization in [`apps/desktop/scripts/notarize.mjs`](apps/desktop/scripts/notarize.mjs). |

---

## Scripts, Testing & Packaging

### Verification Pipeline

```bash
# Formatting, linting, typechecking, and full workspace builds
npm run format:check   # or `npm run format` to auto-fix
npm run lint
npm run typecheck
npm run build

# Full Vitest unit & integration suite across packages/*, apps/*, tests/*
# Currently 90 test files / 183 tests
npm test

# Watch mode during development
npm run test:watch

# Playwright Electron Desktop E2E test (requires `npm run build` first)
npm run test:e2e
```

### Engine Verification & Smoke Utilities

```bash
# Interactive dual-profile login verification against real `agy` CLI profiles
node scripts/verify-dual-login.mjs --login a
node scripts/verify-dual-login.mjs --login b

# Smoke-test packaged macOS app under restricted GUI PATH (/usr/bin:/bin:/usr/sbin:/sbin)
npm run pack:dir --workspace=@multigravity/desktop
node scripts/smoke-packaged-mac.mjs
```

### Desktop Packaging (`electron-builder`)

```bash
npm run pack:dir --workspace=@multigravity/desktop    # Unpacked directory bundle
npm run pack:mac --workspace=@multigravity/desktop    # macOS .dmg (universal / arm64)
npm run pack:win --workspace=@multigravity/desktop    # Windows NSIS .exe
npm run pack:linux --workspace=@multigravity/desktop  # Linux AppImage & .deb
```

CI builds and tagged releases (`v*`) are automated in [`.github/workflows/build-release.yml`](.github/workflows/build-release.yml).

---

## Relay Hosting (Docker / Fly.io / Cloud Run)

The relay exposes HTTP endpoints (`GET /healthz`, `GET /push/vapid-public-key`, `POST /push/subscribe`, `POST /push/dispatch`) alongside its WebSocket router:

```bash
# Build & run locally with Docker
docker build -f apps/relay/Dockerfile -t multigravity-relay:latest .
docker run --rm -p 8787:8787 multigravity-relay:latest
curl -fsSL http://127.0.0.1:8787/healthz
```

For full **Fly.io** (`apps/relay/fly.toml`) and **Google Cloud Run** (`apps/relay/cloudrun.yaml`) deployment steps, see [`docs/RELAY_HOSTING.md`](docs/RELAY_HOSTING.md).

---

## Documentation Index

- [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) — First-run setup, folder trust, diffs, editor, queues, presets, exports, and remote mobile pairing.
- [`docs/SECURITY.md`](docs/SECURITY.md) — Credential isolation, Electron sandboxing, remote allowlist policy, and E2EE architecture.
- [`docs/REMOTE_PROTOCOL.md`](docs/REMOTE_PROTOCOL.md) — Wire specification for `mg-e2ee-v1`, pairing URL format, relay frames, and RPC actions.
- [`docs/RELAY_HOSTING.md`](docs/RELAY_HOSTING.md) — Hosting the blind relay via Docker, Fly.io, or Cloud Run.
- [`docs/ENGINE_PROTOCOL_SPEC.md`](docs/ENGINE_PROTOCOL_SPEC.md) & [`docs/ENGINE_PIN.json`](docs/ENGINE_PIN.json) — Antigravity CLI (`agy`) protocol details, stream parsing, and version pin.
- [`docs/CLI_PROBE.md`](docs/CLI_PROBE.md) & [`docs/TERMS_AND_COMPLIANCE.md`](docs/TERMS_AND_COMPLIANCE.md) — Engine CLI discovery notes and compliance guidelines.
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) & [`docs/PRD_TRACEABILITY.md`](docs/PRD_TRACEABILITY.md) — Step-by-step build plan and PRD FR/NFR traceability matrix.
- [`docs/BENCHMARK_REPORT.md`](docs/BENCHMARK_REPORT.md), [`docs/NFR_BENCHMARK_P0.md`](docs/NFR_BENCHMARK_P0.md), [`docs/SECURITY_AUDIT_P0.md`](docs/SECURITY_AUDIT_P0.md), [`docs/SECURITY_AUDIT_P1.md`](docs/SECURITY_AUDIT_P1.md) — NFR benchmarks and P0/P1 security audit reports.
- [`docs/GATE_1_REPORT.md`](docs/GATE_1_REPORT.md), [`docs/GATE_2_REPORT.md`](docs/GATE_2_REPORT.md), [`docs/GATE_3_REPORT.md`](docs/GATE_3_REPORT.md) — Verification gate reports.
