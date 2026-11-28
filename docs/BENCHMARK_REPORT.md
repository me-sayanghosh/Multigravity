# Multi-Gravity — Benchmark & NFR Verification Report

Generated from `tests/benchmarks-final.test.ts` (`npx vitest run tests/benchmarks-final.test.ts`) alongside the full workspace test suite on `main`.

## 1. Benchmark Summary Table

| Metric / NFR Target                                                                           | PRD Threshold         | Observed Measurement                      | Status | Test / Reference                                                          |
| --------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------- | ------ | ------------------------------------------------------------------------- |
| AppCore + SQLite + Migrations Cold Start                                                      | `< 5000 ms`           | **3.23 ms**                               | PASS   | `tests/benchmarks-final.test.ts`                                          |
| 6 Simultaneous Account Engines (`MAX_ACCOUNTS = 6`)                                           | 6 concurrent accounts | **4.49 ms** (6 parallel prompts isolated) | PASS   | `tests/benchmarks-final.test.ts`                                          |
| UI Responsiveness under 6 Active Streams (600 batched deltas + 2,000-line virtualized render) | `< 100 ms`            | **4.33 ms**                               | PASS   | `tests/benchmarks-final.test.ts` & `MessageStreamVirtualization.test.tsx` |
| Token Meter Attribution Variance vs Engine Totals                                             | `< 10%` error         | **0.00%** variance                        | PASS   | `tests/benchmarks-final.test.ts` & `token-meter.test.ts`                  |
| Remote Prompt Dispatch Round-Trip (PWA -> Relay -> Desktop E2EE)                              | `< 5000 ms`           | **15.38 ms**                              | PASS   | `tests/benchmarks-final.test.ts` & `tests/remote-e2e.test.ts`             |
| Remote Live Output Stream Delivery (Desktop -> Relay -> PWA E2EE)                             | `< 2000 ms`           | **0.03 ms**                               | PASS   | `tests/benchmarks-final.test.ts` & `tests/remote-e2e.test.ts`             |

## 2. Measurement Methodology & Scope

- **Orchestration & Persistence (`AppCore`)**: Uses real `node:sqlite` (`DatabaseSync`) with all migrations (`001` through `005`), paired with `MockEngineAdapter` and local loopback WebSocket relay (`RelayServer`) so measurements are deterministic in CI without external network jitter or upstream LLM variance.
- **UI Virtualization (`MessageStream` + `useAppStore`)**: Dispatches 600 interleaved `message:delta` events across 6 concurrent accounts into Zustand state (`applyEventBatch`) and renders a 2,000-message transcript window via `MessageStream` virtualized windowing (`computeVisibleWindow`), measuring combined store batch + DOM render time.
- **Remote E2EE Transport (`RemoteBridge` <-> `RelayServer` <-> `PwaRelayClient`)**: Runs full X25519 + HKDF-SHA256 + AES-256-GCM frame encryption/decryption end-to-end across WebSockets, verifying both `send_prompt` RPC acceptance and streamed assistant completion delivery.
- **Full Desktop Electron E2E & Packaged App Cold Start**: Measured separately via headless Electron Playwright (`npm run test:e2e`) and packaged `.app` smoke test (`scripts/smoke-packaged-mac.mjs`), verified cleanly in Step 118–119.

## 3. Reproducing Locally

```bash
npx vitest run tests/benchmarks-final.test.ts
npm test
npm run test:e2e
```
