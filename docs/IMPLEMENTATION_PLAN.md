# Multi-Gravity — 120-Step Implementation Plan

> Derived from [Multi-Gravity PRD.pdf](../Multi-Gravity%20PRD.pdf) (Nov 28, 2026) and Antigravity CLI protocol research (`agy acp`, `agy -p --output-format stream-json`, `agy models`, `settings.json`).
>
> **Execution Discipline:** Implement one step at a time, re-verify its acceptance criteria, commit to `main`, and proceed to the next step. **Gate Rule:** Nothing is built past a Milestone Gate until all gate criteria pass.

---

## Architecture Summary

- **4-Layer Desktop App (Electron + React + TypeScript + Zustand)**
  1. **UI Layer (`apps/desktop/src`)**: Account rail, Task view, Diff review (Monaco), Overview screen (P1), Accounts settings, Paired devices settings (P1), Embedded editor (P2).
  2. **App Core (`apps/desktop/electron`)**: State store, IPC bridge, Typed Event Bus, Task Manager & Queue (P1), Usage Meter, Git Worktree Manager (`simple-git`), Folder/Ignore Policy Engine, Notifications (P1), Keep-Awake, Remote Bridge.
  3. **Local Storage (`SQLite`)**: `accounts`, `tasks`, `workspace_roots`, `messages`, `change_sets`, `usage_records`, `paired_devices` (+ `workspace_presets` in P2). Zero credentials in DB or logs.
  4. **Engine Host**: Isolated Node child process per account (`<= 6`) via `IAgentEngineAdapter` wrapping official `agy` CLI (`agy acp` / `stream-json`) with isolated profile directories.
- **Remote Control (`apps/relay` + `apps/pwa`)**: Small Node WebSocket blind E2EE relay + React PWA with WebAuthn Passkey/PIN lock and Web Push notifications.

---

## Milestone 0: Feasibility, Protocol Discovery & Gate 1 (Steps 1–12)

- [x] **Step 001** — Initialize repository hygiene (`.gitignore`, unstage `.DS_Store`, commit `docs/IMPLEMENTATION_PLAN.md`).
  - *Verify:* `git status` clean of `.DS_Store`; `docs/IMPLEMENTATION_PLAN.md` contains 120 numbered steps.
- [x] **Step 002** — Document Antigravity Terms of Service & compliance boundaries (`docs/TERMS_AND_COMPLIANCE.md`).
  - *Verify:* Explicit rules for user-owned accounts only, no token extraction/reuse, no quota pooling, official `agy` CLI subprocess only.
- [x] **Step 003** — Document `agy` Engine Protocol Specification (`docs/ENGINE_PROTOCOL_SPEC.md`) covering `agy acp` JSON-RPC, `--output-format stream-json`, `agy models`, and `settings.json`.
  - *Verify:* Protocol spec covers streaming events, interactive permission prompts, model/effort flags (`xhigh` for Extra), and exit/error codes.
- [x] **Step 004** — Install Antigravity CLI (`agy`) locally and verify `agy --version` and binary path discovery.
  - *Verify:* `agy --version` exits 0; exact version recorded for adapter pinning.
- [x] **Step 005** — Probe `agy --help`, `agy acp --help`, and `agy models --help` to capture exact CLI flags supported on this machine.
  - *Verify:* Probe output archived in `docs/CLI_PROBE.md`.
- [x] **Step 006** — Build profile-isolation spike script (`scripts/spike-profile-isolation.mjs`) testing per-account `HOME` / `XDG_CONFIG_HOME` / Keychain vs `user-data` isolation.
  - *Verify:* Script spawns two isolated `agy` environments without colliding config files.
- [ ] **Step 007** — Verify simultaneous authenticated sessions across 2+ isolated profiles with zero sign-outs when switching/running concurrently.
  - *Verify:* Both accounts execute a test prompt concurrently and return distinct responses.
- [x] **Step 008** — Verify `agy models` per account and parse model availability + effort tiers (`Hydrogen` Low/Medium/High/Extra->`xhigh`, fixed Orchestrator `Carbon`/`Argon`).
  - *Verify:* Parser script extracts per-account model JSON accurately.
- [ ] **Step 009** — Test `agy -p --output-format stream-json --input-format stream-json` multi-turn NDJSON streaming (`init`, `step_update`, `result`, `usage`).
  - *Verify:* Multi-turn script preserves `conversation_id` and emits `usage` counts.
- [ ] **Step 010** — Test `agy acp` JSON-RPC session lifecycle, streaming updates, multi-root workspace folders, and interactive `Allow`/`Deny` permission roundtrip.
  - *Verify:* ACP spike script triggers a command approval request and resolves it via JSON-RPC.
- [ ] **Step 011** — Verify quota-hit and auth-required error payloads from `agy` so `quota_hit` vs `error` states are distinguishable.
  - *Verify:* Error classification matrix documented and unit-tested.
- [ ] **Step 012** — **GATE 1:** Publish `docs/GATE_1_REPORT.md` confirming CLI isolated concurrent logins, `agy models`, terms review, and structured output.
  - *Verify:* All Gate 1 criteria checked and signed off before Milestone 1 begins.

---

## Milestone 1: Prototype — Electron Shell, 2 Engines, Streaming & Badges (Steps 13–36)

- [ ] **Step 013** — Initialize npm workspaces monorepo (`package.json`, `tsconfig.base.json`, `apps/desktop`, `apps/relay`, `apps/pwa`, `packages/shared`).
  - *Verify:* `npm workspaces` resolves all packages; `tsc --noEmit` passes.
- [ ] **Step 014** — Configure `eslint`, `prettier`, and `vitest` across workspaces with root `lint`, `typecheck`, and `test` scripts.
  - *Verify:* `npm run lint && npm run typecheck && npm test` passes.
- [ ] **Step 015** — Define core domain types in `packages/shared` for the 7 entities (`Account`, `Task`, `WorkspaceRoot`, `Message`, `ChangeSet`, `UsageRecord`, `PairedDevice`) and `AccountStatus`.
  - *Verify:* Type unit tests / schema validation tests pass.
- [ ] **Step 016** — Define model & effort catalog types (`low | medium | high | xhigh`, fixed-config orchestrators, default `medium` helper) in `packages/shared`.
  - *Verify:* `vitest` validates effort mapping (`Extra` <-> `xhigh`) and disabled-state metadata.
- [ ] **Step 017** — Define typed IPC channel contracts & Event Bus payload types in `packages/shared`.
  - *Verify:* Shared IPC contract compiles cleanly across main, preload, and renderer.
- [ ] **Step 018** — Scaffold Electron main process, Vite + React + TypeScript renderer, and `contextBridge` preload in `apps/desktop`.
  - *Verify:* Electron dev window boots and renders React shell with IPC ping/pong passing.
- [ ] **Step 019** — Implement system-following dark/light theme, CSS design tokens, and typography/layout shell (Rail + Main Pane).
  - *Verify:* Theme reacts to `prefers-color-scheme`; component render test passes.
- [ ] **Step 020** — Implement SQLite bootstrap (`better-sqlite3`, WAL mode, foreign keys ON) and versioned migration runner in `apps/desktop/electron/db`.
  - *Verify:* Migration runner unit test creates/upgrades DB cleanly in temp dir.
- [ ] **Step 021** — Write SQLite migration `001_initial.sql` for all 7 entities keyed by `account_id` / `task_id`.
  - *Verify:* Schema test asserts all tables, columns, indexes, and FK cascades exist.
- [ ] **Step 022** — Implement `AccountRepository`, `TaskRepository`, and `MessageRepository` with unit tests.
  - *Verify:* CRUD and restart-persistence tests pass on SQLite.
- [ ] **Step 023** — Define `IAgentEngineAdapter` abstraction in `apps/desktop/electron/engine` decoupling App Core from raw CLI flags.
  - *Verify:* Mock adapter passes contract test suite.
- [ ] **Step 024** — Implement `AgyCliAdapter` with launch-time binary lookup, pinned version check, and missing-CLI diagnostic error.
  - *Verify:* Unit tests verify version parsing and missing-CLI error path.
- [ ] **Step 025** — Implement `ProfileDirectoryManager` creating isolated per-account profile roots (`profiles/<accountId>`) and guaranteeing zero secrets in DB/logs.
  - *Verify:* Unit test asserts separate profile paths per account and strict `0700` permissions.
- [ ] **Step 026** — Implement `EngineProcessSupervisor` spawning one isolated Node child process per account lazily with crash isolation.
  - *Verify:* Crash test kills Engine A and asserts Engine B continues streaming uninterrupted.
- [ ] **Step 027** — Implement NDJSON / ACP stream parser translating CLI stdout/stderr into typed `EngineEvent`s.
  - *Verify:* Fixture tests parse `init`, `step_update` deltas, `tool_call`, `permission_request`, `result`, and `quota_hit`.
- [ ] **Step 028** — Implement `AppEventBus` and `AccountStateMachine` driving live status transitions (`idle`, `running`, `waiting_approval`, `done`, `quota_hit`, `error`).
  - *Verify:* State machine unit tests cover all valid transitions and timestamps.
- [ ] **Step 029** — Implement Zustand store in React renderer keyed by `accountId` with throttled/batched IPC event subscription.
  - *Verify:* Store unit tests verify switching `activeAccountId` preserves background streams.
- [ ] **Step 030** — Build `AccountRail` UI component (label, non-color-only status badge with icon+text, running-task count, active highlight).
  - *Verify:* Component tests assert all 6 statuses render distinct icon+text labels.
- [ ] **Step 031** — Build prototype `TaskView` UI component (streaming messages/logs, prompt composer, start/stop controls).
  - *Verify:* Switching between 2 accounts renders each account's live stream without stopping either.
- [ ] **Step 032** — Implement isolated Google OAuth sign-in flow (`Add Account` triggers isolated `agy` auth, polls auth completion, caches model list).
  - *Verify:* Integration test with mock/real auth flow creates `Account` row without storing credentials in SQLite.
- [ ] **Step 033** — Implement graceful shutdown (`app.before-quit` terminates child engines cleanly) and SQLite state reload on startup.
  - *Verify:* Restart test reloads saved accounts, tasks, and message history.
- [ ] **Step 034** — Write 2-account parallel execution integration test (two engines running simultaneously while UI switches views).
  - *Verify:* Automated test passes with zero cross-talk or engine interruption.
- [ ] **Step 035** — Measure cold startup latency (`< 5s` usable UI) and UI interaction latency (`< 100ms`) under 2 concurrent streams.
  - *Verify:* Timing test logs pass thresholds.
- [ ] **Step 036** — **GATE 2:** Publish `docs/GATE_2_REPORT.md` verifying 2 accounts run in parallel in Electron with streaming logs and live status badges.
  - *Verify:* All Gate 2 criteria verified on `main`.

---

## Milestone 2: MVP (v1) — All P0 Requirements (FR1–FR10) on Up to 6 Accounts (Steps 37–78)

- [ ] **Step 037** — Enforce 6-account limit, label editing, account removal (cleaning profile folder + DB cascade), and re-authentication (FR1, FR2).
  - *Verify:* Unit + UI tests enforce max 6 accounts and clean removal.
- [ ] **Step 038** — Build `AccountsSettings` screen (Add, Rename, Re-authenticate, Remove, guided `agy` CLI install instructions when missing).
  - *Verify:* Component tests cover empty state, CLI-missing wizard, and 6-account limit.
- [ ] **Step 039** — Implement per-account `ModelCatalogService` (`agy models` / ACP capability query) hiding/greying out models unavailable on the account's plan.
  - *Verify:* Tests verify plan-restricted models are disabled/hidden per account.
- [ ] **Step 040** — Build `ModelAndEffortPicker` UI (Gemini 4 Hydrogen `Low/Medium/High/Extra->xhigh`, adjustable Gemini `Low/Medium/High`, fixed Orchestrator `Carbon`/`Argon` disabled with reason, new-task `Medium` default) (FR4).
  - *Verify:* Component tests verify all 3 model types and default `Medium`.
- [ ] **Step 041** — Implement `WorkspaceRootRepository` and Electron folder-picker IPC for attaching multiple folders (`editable` vs `read-only`) per task (FR7).
  - *Verify:* Repo & IPC tests verify multi-root attachment and mode persistence.
- [ ] **Step 042** — Implement `.gitignore` + per-task ignore-pattern matcher (`node_modules`, build output, `.git`, custom globs) and on-demand read guardrails (no preloading).
  - *Verify:* Unit tests verify ignored paths are excluded from workspace scans/reads.
- [ ] **Step 043** — Implement folder size & file-count scanner with configurable large-folder pre-start warning dialog.
  - *Verify:* Large synthetic directory triggers warning before engine start.
- [ ] **Step 044** — Build `FolderChips` UI component showing attached folders, `editable`/`read-only` toggle, ignore rules editor, and size badge (FR7).
  - *Verify:* Component tests verify adding/removing/toggling folder modes.
- [ ] **Step 045** — Implement `GitWorktreeManager` (`simple-git`) creating one isolated git worktree per editable repository root per task (FR9).
  - *Verify:* Integration test creates 2 worktrees on the same repo on separate branches and cleans up cleanly.
- [ ] **Step 046** — Handle non-git editable folders and nested/shared repo edges safely with clear user warnings and rollback safety.
  - *Verify:* Unit tests cover non-git directory, dirty repo, and detached HEAD edge cases.
- [ ] **Step 047** — Write parallel-agent worktree isolation integration test proving 2+ concurrent tasks on the same repo never overwrite each other's files (FR9).
  - *Verify:* Parallel edit test passes with distinct commits/files per worktree.
- [ ] **Step 048** — Upgrade `TaskManager` to orchestrate up to 6 concurrent account engines, worktree setup, and task cancellation/resume (FR3).
  - *Verify:* Unit + integration tests verify 6 simultaneous tasks with independent lifecycles.
- [ ] **Step 049** — Implement `ApprovalManager` intercepting risky commands (shell exec, delete, outside-root path access) across all accounts and pausing engine in `waiting_approval` (FR8).
  - *Verify:* Approval queue unit tests verify pause/resume on `allow`/`deny`.
- [ ] **Step 050** — Build `ApprovalPromptBanner` & modal in `TaskView` with command/path details, risk indicator, `Approve`, `Reject`, and `Edit Command` (FR8).
  - *Verify:* Component + IPC tests verify approve/reject resumes engine cleanly.
- [ ] **Step 051** — Implement `ChangeSetRepository` and `GitDiffCollector` computing changed file lists and before/after diffs from task worktrees (FR8).
  - *Verify:* Diff collector unit tests detect added, modified, and deleted files accurately.
- [ ] **Step 052** — Build `DiffReview` screen (changed files list, side-by-side diff view, `Approve`, `Reject`, and `Request Changes` comment composer) (FR8).
  - *Verify:* Component tests verify diff selection, approval, and change-request feedback loop.
- [ ] **Step 053** — Implement `WorktreeApplyService` to merge/apply approved `ChangeSet` back into the original workspace folder with conflict detection.
  - *Verify:* Integration test applies approved worktree diff cleanly and rejects conflicting state safely.
- [ ] **Step 054** — Enhance `TaskView` streaming chat & logs with markdown/code rendering, collapsible tool-execution blocks, and log filtering (FR6).
  - *Verify:* Component tests render tool calls, errors, and markdown code blocks cleanly.
- [ ] **Step 055** — Virtualize chat/log message list in `TaskView` to keep UI interactions `< 100ms` when 6 agents stream rapidly.
  - *Verify:* Benchmark test with 6×1000-line streams keeps frame/input latency `< 100ms`.
- [ ] **Step 056** — Implement full keyboard navigation (`Cmd+1..6` account switch, `Esc`, `Tab` focus rings, arrow navigation, `y`/`n` approval shortcuts).
  - *Verify:* Keyboard-only E2E test navigates rail, composer, approvals, and diff review.
- [ ] **Step 057** — Audit & enforce accessible status badges (icons + text labels + `aria-live` announcements, never color alone).
  - *Verify:* Accessibility automated check (`axe-core` or Playwright a11y snapshot) passes with zero critical violations.
- [ ] **Step 058** — Implement central log redaction middleware scrubbing OAuth tokens, API keys, and auth URLs from all log files and SQLite records.
  - *Verify:* Redaction unit tests assert secrets are masked in logs and never persisted in DB.
- [ ] **Step 059** — Implement optional `keepAwake` toggle (`electron.powerSaveBlocker`) active only while tasks are running.
  - *Verify:* Unit test verifies blocker starts on first running task and stops when all idle.
- [ ] **Step 060** — Implement launch-time engine version pinning & compatibility warning modal when installed `agy` version mismatches supported range.
  - *Verify:* Version mismatch unit/UI test triggers warning without crashing app.
- [ ] **Step 061** — Build 6-account concurrency & fault-isolation test suite (5 running + 1 crashing / hitting quota simultaneously).
  - *Verify:* Stress test passes with 0 cross-account impact.
- [ ] **Step 062** — Configure `electron-builder.yml`, app icons, macOS entitlements (`entitlements.mac.plist`), hardened runtime, and `dmg` (arm64/x64) + Windows NSIS targets (FR10).
  - *Verify:* `electron-builder --dir` builds unpacked app bundle cleanly.
- [ ] **Step 063** — Implement `electron-updater` auto-update manager and Settings UI controls (`Check for updates`, download progress, `Restart to update`) (FR10).
  - *Verify:* Update-manager unit tests cover available, downloading, downloaded, and error states.
- [ ] **Step 064** — Add macOS notarization script/config and Windows code-signing CI pipeline (`.github/workflows/build-release.yml`) (FR10).
  - *Verify:* Workflow YAML validates and dry-run packaging succeeds.
- [ ] **Step 065** — Verify packaged macOS app bundle launch (`< 5s` startup, SQLite init, `agy` binary detection outside login shell `PATH`).
  - *Verify:* Packaged `.app` smoke test passes.
- [ ] **Step 066** — Verify Windows packaging & path handling compatibility (`APPDATA`, `.exe`/`.cmd` resolution, worktree paths).
  - *Verify:* Cross-platform path unit tests pass.
- [ ] **Step 067** — Write Playwright Electron E2E test suite covering FR1–FR9 end-to-end flows.
  - *Verify:* E2E suite runs headless and passes all P0 scenarios.
- [ ] **Step 068** — Perform P0 security & privacy audit (credential isolation, folder bounds, risky command gating, zero unwanted telemetry).
  - *Verify:* Audit checklist `docs/SECURITY_AUDIT_P0.md` passes.
- [ ] **Step 069** — Run NFR benchmark suite (`< 5s` startup, `< 100ms` UI under 6 agents, persistence across restart, isolated crashes).
  - *Verify:* Benchmark report passes all targets.
- [ ] **Step 070** — Fix defects and polish edge cases uncovered in E2E & NFR testing.
  - *Verify:* Full suite passes cleanly after fixes.
- [ ] **Step 071** — Implement startup orphan cleanup for stale `agy` child processes and abandoned temporary worktrees after crashes.
  - *Verify:* Recovery unit test cleans orphan PIDs/worktrees safely.
- [ ] **Step 072** — Implement per-task ignore-pattern editor & workspace trust confirmation dialog.
  - *Verify:* Component & persistence tests pass.
- [ ] **Step 073** — Add keyboard shortcut cheatsheet modal (`Cmd+/`) and focus restoration after modal dismissal.
  - *Verify:* Component tests verify modal focus trap and restoration.
- [ ] **Step 074** — Harden `agy` PATH discovery across macOS/Windows GUI environments (`~/.local/bin`, Homebrew, `%LOCALAPPDATA%\agy\bin`, custom path setting).
  - *Verify:* Locator tests cover all fallback paths and user override.
- [ ] **Step 075** — Add redacted Diagnostic Bundle exporter (app version, `agy` version, redacted logs, DB stats) for bug reports.
  - *Verify:* Export test verifies zip/json contains zero credentials or source code.
- [ ] **Step 076** — Run full verification suite (`lint`, `typecheck`, `unit`, `integration`, `e2e`) across workspace.
  - *Verify:* Zero errors/warnings across all checks.
- [ ] **Step 077** — **GATE 3:** Verify 4+ (up to 6) accounts running tasks concurrently with 0 sign-outs, `< 2 min` account onboarding, and uninterrupted fault isolation.
  - *Verify:* Gate 3 benchmark and manual/E2E checklist pass.
- [ ] **Step 078** — Publish `docs/GATE_3_REPORT.md` and tag `v1.0.0-rc1` MVP readiness on `main`.
  - *Verify:* Report committed and git tag verified.

---

## Milestone 3A: Fast Follow P1 — Meter, Overview, Notifications, Queue & Remote Control (Steps 79–108)

- [ ] **Step 079** — Implement `UsageRepository` (`usage_records` table) persisting per-account, per-task, and per-folder token metrics (FR11).
  - *Verify:* Repository tests verify accurate aggregation queries.
- [ ] **Step 080** — Implement `TokenMeterService` tracking per-folder-read, per-task, and per-account usage (`< 10%` variance vs engine-reported totals) (FR11).
  - *Verify:* Reconciliation unit test asserts meter vs engine `usage` variance `< 10%`.
- [ ] **Step 081** — Build `TokenMeter` UI widget beside the effort selector showing current effort, task tokens, folder-read breakdown, and account total (FR11).
  - *Verify:* Component tests verify breakdown popover and live updates.
- [ ] **Step 082** — Implement automatic long-chat compaction service summarizing older turns via engine/local summary while keeping recent context intact (P1).
  - *Verify:* Compaction unit test reduces context tokens when turn threshold exceeded.
- [ ] **Step 083** — Build `OverviewScreen` displaying one live card per account (status badge, current task, model/effort, token meter, quick jump/stop) (FR12).
  - *Verify:* Component + keyboard navigation tests pass for 1–6 accounts.
- [ ] **Step 084** — Implement `NotificationService` firing native desktop notifications on `task_done`, `approval_needed`, and `quota_hit` with click-to-focus (FR13).
  - *Verify:* Unit tests verify notification throttling, deduplication, and deep-link focus.
- [ ] **Step 085** — Implement `TaskQueueRepository` and `AccountTaskQueue` (`enqueue`, `reorder`, `remove`, `auto-dispatch` on idle) per account (FR14).
  - *Verify:* Queue state machine tests verify strict per-account FIFO execution.
- [ ] **Step 086** — Build `TaskQueuePanel` UI inside `TaskView` and `OverviewScreen` (FR14).
  - *Verify:* Component tests cover queuing, reordering, and canceling pending tasks.
- [ ] **Step 087** — Upgrade `DiffReview` to **Monaco Diff Editor** (`@monaco-editor/react` diff mode) with side-by-side/inline toggle (P1 Tech Stack).
  - *Verify:* Diff view renders Monaco diff cleanly in Electron renderer.
- [ ] **Step 088** — Specify Remote Control E2EE protocol (`docs/REMOTE_PROTOCOL.md`: X25519 ECDH, AES-256-GCM, sequence nonces, device revocation, relay wire schema).
  - *Verify:* Protocol spec covers threat model and every remote action/event.
- [ ] **Step 089** — Implement `packages/crypto` E2EE library (key generation, ECDH shared key derivation, AES-256-GCM encrypt/decrypt, signature verification).
  - *Verify:* Crypto test suite verifies tamper detection, replay rejection, and cross-runtime Node/WebCrypto compatibility.
- [ ] **Step 090** — Build `apps/relay` small Node WebSocket relay service (room registration, blind ciphertext forwarding, heartbeat/presence, rate limits).
  - *Verify:* Relay starts cleanly with zero plaintext inspection.
- [ ] **Step 091** — Write `apps/relay` integration tests (pair handshake forwarding, reconnect recovery, `< 2s` relay latency).
  - *Verify:* Integration suite passes.
- [ ] **Step 092** — Implement `PairedDeviceRepository` (`paired_devices` table) in desktop App Core (FR15, FR20).
  - *Verify:* CRUD and revocation persistence tests pass.
- [ ] **Step 093** — Implement `RemoteBridge` outbound WebSocket client in desktop main process (no inbound ports), bridging `AppEventBus` <-> encrypted relay messages (FR15–FR18).
  - *Verify:* Bridge unit tests verify outbound-only connection and E2EE framing.
- [ ] **Step 094** — Enforce remote security policy in `RemoteBridge` (block account add/remove/re-auth, out-of-root reads, device pairing, security edits, skip-approvals; add optional desktop confirmation for destructive/out-of-root commands).
  - *Verify:* Security policy tests verify all forbidden remote RPCs are rejected server-side.
- [ ] **Step 095** — Build QR Pairing modal (`qrcode`) and `PairedDevicesSettings` screen (list, rename, revoke devices, session TTL) on desktop (FR15, FR20).
  - *Verify:* Component tests verify QR payload omits secrets to relay and revocation updates DB.
- [ ] **Step 096** — Scaffold `apps/pwa` Mobile Web App (React + TypeScript + Vite + PWA `manifest.webmanifest` + Service Worker) (FR16).
  - *Verify:* PWA builds cleanly and passes manifest/service-worker validation.
- [ ] **Step 097** — Implement QR pairing URL ingestion & WebCrypto E2EE key persistence in `apps/pwa` (FR15).
  - *Verify:* Pairing parser and WebCrypto decrypt tests pass against `packages/crypto` vectors.
- [ ] **Step 098** — Implement Passkey (WebAuthn) + PIN unlock screen and auto-expiring remote sessions in `apps/pwa`.
  - *Verify:* Auth gate tests verify locked state blocks data access until unlocked or re-paired.
- [ ] **Step 099** — Implement `apps/pwa` WebSocket relay client with auto-reconnect and "Desktop offline (last seen ...)" status banner (FR16).
  - *Verify:* Offline/online state tests pass.
- [ ] **Step 100** — Build `apps/pwa` Accounts List & Live Output screen showing all accounts, status badges, and `< 2s` live streaming logs (FR16).
  - *Verify:* Mobile viewport UI tests pass.
- [ ] **Step 101** — Build `apps/pwa` Remote Prompt Composer (send prompts, pick model & effort, start/stop tasks) (FR17).
  - *Verify:* Round-trip test verifies prompt reaches desktop engine `< 5s`.
- [ ] **Step 102** — Build `apps/pwa` Remote Approval Banner & Diff Review screen (approve/reject commands and diffs from phone) (FR18).
  - *Verify:* Remote approval resumes desktop engine cleanly.
- [ ] **Step 103** — Implement Web Push (`web-push` VAPID) subscription API in `apps/relay` and push handler in `apps/pwa` service worker (FR19).
  - *Verify:* Push payload test triggers service worker notification for `task_done`, `approval_needed`, `quota_hit`.
- [ ] **Step 104** — Wire desktop `RemoteBridge` -> Relay Web Push dispatch when tasks hit `done`, `waiting_approval`, or `quota_hit` (FR19).
  - *Verify:* Integration test verifies push dispatch on state transitions.
- [ ] **Step 105** — Write Desktop <-> Relay <-> PWA end-to-end test suite (pairing, streaming `< 2s`, prompt `< 5s`, approval, device revocation).
  - *Verify:* Full E2E remote control suite passes.
- [ ] **Step 106** — Add Relay deployment assets (`Dockerfile`, `fly.toml` / Cloud Run config, `docs/RELAY_HOSTING.md`).
  - *Verify:* Docker build and healthcheck pass.
- [ ] **Step 107** — Conduct P1 Remote Control security audit (E2EE, passkey/PIN, revocation, desktop-confirmation rule, offline/last-seen).
  - *Verify:* Audit checklist `docs/SECURITY_AUDIT_P1.md` passes.
- [ ] **Step 108** — Run full P1 regression suite across `desktop`, `relay`, `pwa`, `shared`, `crypto`.
  - *Verify:* All P1 tests, lint, typecheck, and builds pass.

---

## Milestone 3B: Fast Follow P2 & Final Release Polish (Steps 109–120)

- [ ] **Step 109** — Integrate **Embedded Monaco Code Editor** (`P2` / FR21) for browsing and editing files in attached editable worktrees.
  - *Verify:* Editor mounts in Electron renderer with syntax highlighting and tabs.
- [ ] **Step 110** — Wire Monaco Editor workspace file tree, save-to-worktree IPC, read-only lock for reference folders, and live `DiffReview` refresh (FR21).
  - *Verify:* Editing a file updates `ChangeSet` diff automatically.
- [ ] **Step 111** — Implement `WorkspacePresetRepository` and **Saved Workspace Presets** UI (e.g., "Open my 4 workspaces" one-click multi-account setup) (FR22).
  - *Verify:* Preset save/load/launch tests restore account, folders, model, and effort.
- [ ] **Step 112** — Implement **Export Task History** (`JSON` and `Markdown` exporters with secret redaction, optional diffs & usage summary) (FR23).
  - *Verify:* Export unit & UI tests validate output format and redaction.
- [ ] **Step 113** — Implement **Tailscale / Direct Private Network Transport** (`P2` advanced remote option) bypassing relay when reachable over private IP/Tailscale.
  - *Verify:* Direct transport unit/integration test pairs and streams without relay.
- [ ] **Step 114** — Add **Linux Packaging** (`AppImage` and `.deb` in `electron-builder`) and Linux D-Bus/Secret Service diagnostics (P2 Platform).
  - *Verify:* Electron-builder Linux config validates cleanly.
- [ ] **Step 115** — Run full keyboard-only & screen-reader accessibility audit across every P0/P1/P2 view.
  - *Verify:* Zero critical a11y violations across all screens.
- [ ] **Step 116** — Run full performance & accuracy benchmark suite (`< 5s` cold start, `< 100ms` UI under 6 agents, `< 10%` token meter error, `< 2s` remote stream, `< 5s` remote prompt).
  - *Verify:* All 6 PRD success metrics & NFR targets verified in `docs/BENCHMARK_REPORT.md`.
- [ ] **Step 117** — Write `README.md`, `docs/USER_GUIDE.md`, and `docs/SECURITY.md`.
  - *Verify:* Docs accurately match implemented CLI commands, paths, and UI flows.
- [ ] **Step 118** — Run full workspace build, lint, typecheck, and test verification (`desktop`, `relay`, `pwa`, `shared`, `crypto`).
  - *Verify:* 100% pass rate with zero skipped/relaxed checks.
- [ ] **Step 119** — Verify final production packaging smoke tests (macOS `.app`/`.dmg`, PWA bundle, Relay server).
  - *Verify:* Packaged artifacts boot and pass smoke checks.
- [ ] **Step 120** — Publish `CHANGELOG.md`, complete final PRD traceability matrix (`docs/PRD_TRACEABILITY.md`), and commit `v1.0.0` release on `main`.
  - *Verify:* `git status` clean, all 120 steps checked `[x]`, final commit on `main`.
