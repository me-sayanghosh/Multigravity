# Changelog

All notable changes across the **MultiGravity** implementation are documented below.

## [Unreleased]

### Added

- **No account limit:** the 6-account cap is gone; add 10, 20 or more Antigravity accounts.
- **Top bar** now reads `folder / chat name`; the green engine badge, `agy` version, corner Shortcuts button and the account pill above the composer were removed (shortcuts live in Settings, Cmd+/ still opens the cheat sheet).
- **Chat names** are a readable summary of the first prompt instead of a raw 48-character slice.
- **Search bar** on Overview, Scheduled Tasks and Conversation History (also on Skills, Plugins and Accounts).
- **Skills** section: paste a GitHub link to install; skills live once in the app data folder and every account profile is pointed at them, so all current and future accounts can use them.
- **Plugins** section: install / enable / disable / uninstall `agy` plugins on all accounts at once with per-account error reporting.
- **Plugins marketplace:** Marketplace and Installed tabs fed by the catalogs Antigravity caches (featured card, sections, details). Add installs a SHA-256 verified package on every account, even ones that cannot resolve the marketplace by name.
- **Projects sidebar:** chats are grouped by project folder across all accounts (account chip on each chat) with a view menu for Group by Project/Account, Sort by, Running only and which account new chats use.
- **Home screen:** greeting with the Antigravity mark, account and folder chips; the decorative gradient was removed.
- **Automations** replace the demo-only Scheduled Tasks: hourly, daily or weekly prompts stored on disk and started by a scheduler while the app is open, with Run now, per-run chat link and error reporting.
- **Flexible sidebar:** rename, pin, archive/restore and delete chats from a hover menu or right-click, a Pinned section, an Archived-only view, and a sidebar you can drag (or arrow-key) to any width between 220 and 520 px.
- **Sign-in completes reliably:** MultiGravity now finishes adding an account as soon as the engine reports it signed in (login result or profile status), shows real errors from a failed Google exchange, and brings its own window back to the front.
- **Direct Google sign-in:** adding a personal account now opens Google's sign-in page straight away instead of the engine's local "Welcome to Antigravity" page, and the button stays "Continue with Google" while waiting.
- **Plugin install fix:** when the cached marketplace catalog is older than the published package (hash mismatch), install now falls back to `agy` by name instead of showing an integrity error.
- **Accounts page v2:** summary strip (accounts, working now, need attention, tokens), real Google email on each card, status filter, per-card usage metrics, New chat shortcut, "Sign in again" for broken accounts and an inline remove confirmation.
- **Accounts page redesign:** collapsible account cards, each with its own chat history grouped by project folder.

- Several conversations of the same account now run in parallel (one engine process per task, like Antigravity). The account badge reflects the most urgent sibling task (approval needed > running > done), and stopping one task leaves the others untouched.

### Fixed

- Assistant replies no longer appear twice while streaming: deltas are applied idempotently and IPC message snapshots merge with live messages.
- The top bar no longer shows a misleading green "Done" badge for engine health; it now reads "Engine ready / outdated / missing".
- Removed the hard-coded `main` branch chip next to the execution-target picker (it showed a branch that was never read from git).

- Resuming a task (`session/load`) no longer duplicates the saved conversation in the transcript: replayed history is dropped until the engine confirms the load.
- Composer permission modes now drive the real `agy` ACP session mode (`auto` -> `auto`, others -> `default`), at session start and live when the picker changes.
- Signing in the same Google account twice is rejected with the existing account's label.

## [1.1.0] - 2026-12-02

### Added

- **Antigravity-Parity Input Composer & Attachment Pipeline (40-Step Redesign)**
  - Added `AttachmentPreviewStrip` with square `52×52` screenshot/image thumbnails, click-to-preview lightbox, non-image file & folder chips, and inner divider.
  - Added `composerAttachments` supporting screenshot drag-and-drop, folder drag-and-drop (`WorkspaceTrustDialog`), clipboard screenshot/file paste, and any-text paste (with automatic `pasted-text.txt` snippet chips above `12 KB`), plus inline image thumbnail rendering in `MessageStream` user turns.
  - Added `ComposerPlusMenu` (`+` trigger for Attach Files, Attach Folders, `@` File Mentions, `/` Slash Actions, and Task Queue).
  - Redesigned `ModelAndEffortPicker` into an Antigravity-style cascading `Model → Thinking effort` (`Low`, `Medium`, `High`, `Extra High`) popover with `New` and `Paid Pro` plan badges, allowlisted `Upgrade to AI Ultra` link (`SHELL_OPEN_EXTERNAL`), and integrated `View Usage` breakdown (`TokenMeter`).
  - Added `LocalPermissionsPicker` (`Request Review`, `Default`, `Auto`, `Turbo`) backed by SQLite migration `007_task_permission_mode`, `ApprovalManager.shouldAutoApproveForMode`, `AgyCliAdapter` (`--dangerously-skip-permissions` in `turbo`), `AppCore`, and IPC (`TASKS_UPDATE_PERMISSION`).
  - Added `VoiceDictationButton` microphone control and Antigravity circular active/idle Send button styling, plus Playwright E2E coverage in `apps/desktop/e2e/composer-design.spec.ts`.

## [1.0.0] - 2026-11-29

### Added

- **Milestone 0 — Protocol Discovery & Gate 1 (Steps 001–012)**
  - Documented Antigravity CLI compliance boundaries (`docs/TERMS_AND_COMPLIANCE.md`) and protocol specification (`docs/ENGINE_PROTOCOL_SPEC.md`, `docs/CLI_PROBE.md`, `docs/ENGINE_PIN.json`).
  - Added profile-isolation, dual-login, ACP, stream-json, model-parser, and error-classification verification scripts under `scripts/`.
- **Milestone 1 — Core Prototype & Gate 2 (Steps 013–036)**
  - Initialized npm workspaces monorepo (`packages/shared`, `packages/crypto`, `apps/desktop`, `apps/relay`, `apps/pwa`).
  - Added SQLite persistence (`node:sqlite` + versioned migrations), `ProfileDirectoryManager` (`0700` isolated directories), `IAgentEngineAdapter` / `AgyCliAdapter` / `EngineProcessSupervisor`, `AppEventBus`, `AccountStateMachine`, Zustand renderer store, `AccountRail`, `StatusBadge`, and `TaskView`.
- **Milestone 2 — MVP / P0 Features & Gate 3 (Steps 037–078)**
  - Enforced 6-account parallel orchestration (`MAX_ACCOUNTS = 6`) with crash isolation, quota/auth detection, and orphan cleanup.
  - Added dynamic per-account model & effort selection (`ModelAndEffortPicker`), multi-root folder attachments (`editable` vs `read-only`), `.gitignore` / per-task ignore policies, Workspace Trust confirmation, and `GitWorktreeManager` branch isolation.
  - Added interactive command approval gating (`ApprovalManager`, `ApprovalPromptBanner`), Git diff collection (`ChangeSetRepository`, `DiffReview`), approved change application (`WorktreeApplyService`), virtualized message streaming, full keyboard navigation + `ShortcutHelpModal`, accessible status badges, redacted logs & diagnostic bundle export, optional `keepAwake`, `electron-updater`, macOS `.dmg`/notarization & Windows NSIS packaging pipelines, Playwright E2E (`apps/desktop/e2e/desktop-workflows.spec.ts`), and security checks.
- **Milestone 3A — P1 Observability, Queues & E2EE Remote Control (Steps 079–108)**
  - Added `UsageRepository` + `TokenMeterService` + `TokenMeter` popover widget, automatic long-chat compaction, multi-account `OverviewScreen`, native desktop `NotificationService`, and FIFO per-account `TaskQueueRepository` / `TaskQueuePanel`.
  - Upgraded `DiffReview` to offline bundled Monaco Diff Editor with side-by-side/inline toggle.
  - Built end-to-end encrypted Remote Control (`docs/REMOTE_PROTOCOL.md`, `packages/crypto`, blind `apps/relay` WebSocket & VAPID Web Push server, outbound-only desktop `RemoteBridge` + `PairedDeviceRepository` + QR pairing & least-privilege policy, and `apps/pwa` mobile companion with QR `#fragment` pairing, WebAuthn Passkey/PIN gate, offline banner, live output, remote prompt composer, approvals, and diff review).
  - Verified full P1 security audit (`docs/SECURITY_AUDIT_P1.md`), relay Docker/Fly/Cloud Run configs (`docs/RELAY_HOSTING.md`), and Desktop <-> Relay <-> PWA E2E suite (`tests/remote-e2e.test.ts`).
- **Milestone 3B — P2 Polish, Cross-Platform & Release Verification (Steps 109–120)**
  - Added embedded Monaco Code Editor (`WorkspaceCodeEditor.tsx` & `editor-files.ts`) with multi-tabs, read-only folder lock, and live diff refresh on save.
  - Added `WorkspacePresetRepository` + `WorkspacePresetsPanel` for one-click multi-workspace restoration.
  - Added secret-redacted `Markdown` and `JSON` task history exporters (`task-exporter.ts`).
  - Added opt-in Tailscale / private-IP direct E2EE transport (`direct-transport.ts`) with strict RFC1918 / `100.64.0.0/10` / `*.ts.net` validation.
  - Added Linux `AppImage` / `.deb` packaging targets (`apps/desktop/electron-builder.yml`) and D-Bus / Secret Service diagnostics (`diagnostics.ts`).
  - Audited accessibility across all desktop and PWA views, ran final NFR benchmark verification (`docs/BENCHMARK_REPORT.md`), published `README.md`, `docs/USER_GUIDE.md`, and `docs/SECURITY.md`, and validated production macOS `.app`/`.dmg`, PWA, and Relay artifacts.
