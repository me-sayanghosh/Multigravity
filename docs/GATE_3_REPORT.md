# Gate 3 Report — Multi-Gravity Desktop MVP Readiness (v1.0.0-rc1)

**Date:** 2026-11-28
**Status:** PASSED
**Tag:** `v1.0.0-rc1`

## MVP Feature Verification (FR1–FR10)

| Requirement                                                   | Status   | Verification Evidence                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FR1–FR2: Multi-Account Onboarding, Isolation, Status Rail** | Verified | Up to 6 accounts (`MAX_ACCOUNTS = 6`), per-account `0700` isolated `HOME`/`XDG_*` directories, `verify-dual-login.mjs` (2 real accounts concurrently, 0 sign-outs), `account-lifecycle.test.ts`, `AccountsSettings.test.tsx`, `fr1-fr9.spec.ts`                                                               |
| **FR3: Parallel Execution & Fault Isolation**                 | Verified | Simultaneous 6-account run with crash/quota/auth fault injection leaving healthy accounts unaffected (`six-accounts-fault-isolation.test.ts`, `gate3-verification.test.ts`), startup orphan PID & worktree reaper (`orphan-cleanup.test.ts`)                                                                  |
| **FR4: Workspace Roots & Ignore Policy**                      | Verified | Multi-folder attach, Editable / Read-Only mode toggle, Workspace Trust confirmation dialog, `.gitignore` + glob + per-task ignore rules (`ignore-policy.test.ts`, `folder-scanner.test.ts`, `WorkspaceTrustDialog.test.tsx`)                                                                                  |
| **FR5: Model & Effort Selector**                              | Verified | Tabbed `agy models` parser + effort mapping (`Extra -> xhigh`, `ModelAndEffortPicker.test.tsx`)                                                                                                                                                                                                               |
| **FR6: Risky Action Approval Gate**                           | Verified | ACP `session/request_permission` interception, risk classification (`delete`, `execute`, `outside_root`), inline command edit + forwarding (`approval-manager.test.ts`, `app-core.test.ts`, `fr1-fr9.spec.ts`)                                                                                                |
| **FR7–FR9: Git Worktree Isolation & Diff Review**             | Verified | Per-task branch + worktree creation/pruning, edge-case handling (non-git, dirty, detached HEAD), side-by-side diff review & atomic apply (`worktree-manager.test.ts`, `worktree-edges.test.ts`, `worktree-apply.test.ts`, `DiffReview.test.tsx`)                                                              |
| **FR10: Packaging, Updates & Diagnostics**                    | Verified | `electron-builder` macOS `.app`/`.dmg` + Windows NSIS config, notarization hook & GitHub Actions workflow, packaged `.app` cold-launch smoke test `< 5s` with stripped `PATH` (`smoke-packaged-mac.mjs`), `electron-updater` controls (`updater.test.ts`), redacted Diagnostic Bundle (`diagnostics.test.ts`) |

## Quality, Security & NFR Summary

- **Unit & Integration Tests:** 56 Vitest suites / 98 tests passing (`npm test`).
- **End-to-End Electron Suite:** Playwright `apps/desktop/e2e/fr1-fr9.spec.ts` passing (`npm run test:e2e`).
- **Accessibility & Keyboard Navigation:** `Cmd/Ctrl+1..6`, `Cmd/Ctrl+Shift+O`, `Cmd/Ctrl+,`, `Cmd/Ctrl+D`, `Cmd/Ctrl+/`, `Esc`, arrow rail traversal, `y`/`n` approval shortcuts, `ShortcutHelpModal` focus trap & restoration, icon + text + `aria-live` badges (`Accessibility.test.tsx`, `useKeyboardNavigation.test.tsx`, `ShortcutHelpModal.test.tsx`).
- **Security Audit & NFRs:** Documented in `docs/SECURITY_AUDIT_P0.md` and `docs/NFR_BENCHMARK_P0.md` (`4 ms` core boot, `8 ms` 6×1000-event virtualized UI batch/render).
- **Power & Engine Pinning:** `keepAwake` (`powerSaveBlocker`) active strictly when enabled and >= 1 task running; `docs/ENGINE_PIN.json` compatibility warning modal cleanly non-fatal (`power-manager.test.ts`, `EngineCompatibilityModal.test.tsx`).

**Gate Decision:** **PASS** — Approved to proceed to **Milestone 3A (Fast Follow P1)** starting at Step 079.
