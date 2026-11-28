# Multi-Gravity Security Architecture

Multi-Gravity treats multi-account credential isolation, local filesystem bounds, and zero-knowledge remote access as non-negotiable invariants.

## 1. Per-Account Credential Isolation

- **No Shared Credentials**: Multi-Gravity never reads, extracts, pools, caches, or stores user Google passwords, cookies, or OAuth refresh tokens.
- **Isolated `0700` Profile Directories**: Each account executes inside its own dedicated directory (`HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`) with strict `0700` permissions via `ProfileDirectoryManager`.
- **Interactive Own-Flow Auth**: Sign-in runs `agy`'s own Google OAuth flow per profile. Deletion wipes that profile directory cleanly.
- **Secret Redaction**: `RedactedLogger`, `TaskExporter`, `DiagnosticBundlePayload`, and SQLite message persistence run `redactSecrets()` across OAuth tokens (`ya29.*`), authorization codes, API keys, and bearer headers.

## 2. Desktop Process & Workspace Sandboxing

- **Electron Hardening**: Renderer processes run with `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, and strict typed IPC via `contextBridge` (`apps/desktop/electron/main.ts`, `preload.ts`). Monaco Editor runs purely from local bundled workers with zero remote CDN fetches.
- **Git Worktree Isolation & Read-Only Locks**: Concurrent editable folders automatically isolate into separate Git worktrees (`GitWorktreeManager`). Read-only folder attachments block editor writes both in UI (`WorkspaceCodeEditor`) and backend (`editor-files.ts`).
- **Workspace Trust & Approval Gates**: Attached folders are scanned against `.gitignore` + default exclusions (`node_modules`, `.git`, `.multigravity`). High-risk shell commands (`rm -rf`, `sudo`, `git push --force`, `DROP`, out-of-root targets) pause on explicit user approval before execution.
- **Zero Unwanted Telemetry**: Managed CLI sessions launch with `--disable-telemetry`, and the desktop app collects zero background analytics.

## 3. Remote Companion E2EE & Zero-Knowledge Relay

- **Outbound-Only Default Transport**: Desktop `RemoteBridge` connects outbound over WSS (`wss://`) to `apps/relay`; zero public listening ports are bound by default. An opt-in direct transport (`DirectPrivateTransport`) validates strict RFC1918 / Tailscale CGNAT (`100.64.0.0/10`) / `*.ts.net` / loopback addresses before binding.
- **End-to-End Cryptography (`mg-e2ee-v1`)**:
  - Asymmetric key exchange: WebCrypto `X25519` ECDH (`packages/crypto`).
  - Session key derivation: `HKDF-SHA256` with distinct directional keys (`d2mKey`, `m2dKey`).
  - Authenticated encryption: `AES-256-GCM` with canonical AAD binding `roomId`, `fromDeviceId`, `toDeviceId`, `direction`, and `seq`.
  - Replay defense: `ReplayWindow(64)` tracks monotonic sequence numbers and drops duplicates/stale frames.
  - Pairing proofs: Single-use QR `#fragment` tickets verified via `Ed25519` signatures.
- **Blind Relay Enforcement**: `RelayServer` enforces encrypted envelope structure, rejects plaintext key material (`PLAINTEXT_FORBIDDEN`), rate-limits per IP and device, and drops push dispatch notifications that never include account labels, task titles, prompts, or file diffs.
- **Least-Privilege Remote Policy**: Server-side `ALLOWED_REMOTE_ACTIONS` strictly blocks mobile devices from adding/removing accounts, pairing/revoking devices, attaching folders outside pre-attached roots (`FORBIDDEN_OUT_OF_ROOT`), altering security settings, or bypassing approvals. Destructive prompts (`assessRemotePromptRisk`) require explicit local desktop confirmation.
- **Mobile Auth Gate & Revocation**: `PwaAuthManager` locks cached metadata behind WebAuthn Passkeys or salted SHA-256 PINs and expires sessions automatically via configurable `sessionTtlMs`. Revoking a paired device on desktop closes its relay WebSocket (`4003`), removes push subscriptions, and invalidates its E2EE session keys immediately.

## 4. Audit Verification

- P0 Security Audit: [docs/SECURITY_AUDIT_P0.md](SECURITY_AUDIT_P0.md) (`apps/desktop/electron/core/security-audit-p0.test.ts`)
- P1 Remote Security Audit: [docs/SECURITY_AUDIT_P1.md](SECURITY_AUDIT_P1.md) (`tests/security-audit-p1.test.ts`)
