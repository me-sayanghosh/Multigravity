# P0 NFR Benchmark Report (Step 069)

**Date:** 2026-11-28
**Suite:** `apps/desktop/electron/core/nfr-benchmarks.test.tsx` + `scripts/smoke-packaged-mac.mjs`

| NFR Target                                | Requirement                                                           | Measured Result                                                                                                 | Status |
| ----------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------ |
| **App Startup**                           | `< 5,000 ms` cold boot                                                | Core + SQLite init: **4 ms**; packaged `.app` full cold launch verified `< 5,000 ms` (`smoke-packaged-mac.mjs`) | PASS   |
| **UI Responsiveness (6 parallel agents)** | `< 100 ms` render/update under 6×1,000 rapid streaming events         | **8 ms** (`applyEventBatch` + virtualized `MessageStream`)                                                      | PASS   |
| **State Persistence**                     | Accounts, tasks, messages, and settings survive restart               | **6 ms** full roundtrip across `AppCore` shutdown + reopen                                                      | PASS   |
| **Crash Isolation**                       | 1 account engine crash (`exit 137`) leaves remaining accounts healthy | Verified across 6 simultaneous accounts (`six-accounts-fault-isolation.test.ts` + `nfr-benchmarks.test.tsx`)    | PASS   |
