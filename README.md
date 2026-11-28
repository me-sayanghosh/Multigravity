# Multi-Gravity

Parallel multi-account AI agent command center built on top of Google Antigravity (`agy`), featuring an isolated Electron desktop workspace manager, blind zero-knowledge E2EE relay server, and mobile PWA companion.

## Architecture & Workspaces

- `packages/shared` (`@multigravity/shared`): Shared TypeScript domain entities, model catalog, and strict typed IPC contracts.
- `packages/crypto` (`@multigravity/crypto`): WebCrypto E2EE primitives (`X25519` ECDH, `Ed25519` pairing signatures, `HKDF-SHA256`, `AES-256-GCM` AEAD, `ReplayWindow`).
- `apps/desktop` (`@multigravity/desktop`): Electron 36.9.5 + React 19 desktop app with isolated profile directories (`0700`), local SQLite (`node:sqlite`), Git worktree branch isolation, embedded Monaco Diff & Code Editors, workspace presets, and outbound-only `RemoteBridge`.
- `apps/relay` (`@multigravity/relay`): Blind zero-knowledge WebSocket relay + `web-push` VAPID push dispatcher with Dockerfile, Fly.io (`fly.toml`), and Cloud Run (`cloudrun.yaml`) configs.
- `apps/pwa` (`@multigravity/pwa`): Offline-capable Vite + React mobile PWA companion with QR `#fragment` pairing, WebAuthn Passkey / salted SHA-256 PIN gate, live streams, remote prompt composer, approvals, and diff review.

## Quick Start (Development)

Requirements: Node.js `>= 20.0.0` (tested with Node 22) and Antigravity CLI (`agy`, pinned `1.5.19`, range `>=1.5.19 <2.0.0`) installed on PATH or configured in Accounts & Settings.

```bash
npm install
npm run build --workspace=@multigravity/shared
npm run build
npm run dev --workspace=@multigravity/desktop
```

### Running Relay & Mobile PWA Locally

```bash
# Terminal 1: Start blind relay (defaults to port 8787 / /healthz)
node apps/relay/dist/index.js

# Terminal 2: Start mobile PWA
npm run dev --workspace=@multigravity/pwa
```

## Verification & Packaging Commands

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test
npm run test:e2e

# Desktop installers (macOS / Windows / Linux)
npm run pack:dir --workspace=@multigravity/desktop
npm run pack:mac --workspace=@multigravity/desktop
npm run pack:win --workspace=@multigravity/desktop
npm run pack:linux --workspace=@multigravity/desktop
```

## Documentation Index

- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — Onboarding, multi-account management, folders & worktrees, queues, presets, exports, and remote mobile pairing.
- [docs/SECURITY.md](docs/SECURITY.md) — Threat model, credential isolation, least-privilege remote policy, and E2EE architecture.
- [docs/REMOTE_PROTOCOL.md](docs/REMOTE_PROTOCOL.md) — `mg-e2ee-v1` cryptographic protocol and RPC catalog.
- [docs/RELAY_HOSTING.md](docs/RELAY_HOSTING.md) — Self-hosting the blind relay on Docker, Fly.io, or Cloud Run.
- [docs/BENCHMARK_REPORT.md](docs/BENCHMARK_REPORT.md) — NFR latency, UI responsiveness, and token accuracy benchmarks.
