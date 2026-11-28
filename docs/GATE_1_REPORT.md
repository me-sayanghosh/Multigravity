# Milestone 0 — Gate 1 Feasibility Report

> **Status: PASSED** (`2026-11-28`)
> **Engine Verified:** Antigravity CLI (`agy`) `v1.5.19` (`darwin_arm64` at `/Users/sayanghosh/.local/bin/agy`)

## Gate 1 Criteria Verification

| Criterion                                                  | Result   | Evidence                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **CLI runs isolated, simultaneous logins (`0` sign-outs)** | **PASS** | `scripts/spike-profile-isolation.mjs` & `scripts/verify-dual-login.mjs --verify` ran `profile-a` (`sayanghosh1887@gmail.com`) and `profile-b` (`gmoumitapolu@gmail.com`) concurrently via isolated `HOME`/`XDG_*` directories; both executed parallel `agy acp` prompts (`mango`, `cedar`) and `profile-a` remained authenticated afterward (`agy models` succeeded).          |
| **Per-account model list via `agy models`**                | **PASS** | `scripts/spike-models-parser.mjs` parsed 10 tab-delimited model variants (`gemini-4-hydrogen-{low,medium,high,xhigh}`, `gemini-3.8-flash-{low,medium,high}`, `claude-sonnet-4-6`, `claude-opus-4-6-thinking`, `gpt-oss-120b-medium`).                                                                                                                                          |
| **Google Antigravity Terms reviewed**                      | **PASS** | `docs/TERMS_AND_COMPLIANCE.md` documents compliance guardrails: official `agy` subprocess only, zero OAuth token extraction/reuse, zero quota pooling, user-owned accounts only.                                                                                                                                                                                               |
| **Structured output & permissions verified**               | **PASS** | `scripts/spike-stream-json.mjs` verified multi-turn NDJSON (`init`, `step_update`, `result`, `usage`). `scripts/spike-acp.mjs` verified `agy acp` JSON-RPC 2.0 (`initialize`, `session/new` with `additionalDirectories`, `sessionConfigOptions` for `model`/`thought_level`/`mode`, `session/update`, and interactive `session/request_permission` `Allow`/`Deny` roundtrip). |
| **Error & quota classification verified**                  | **PASS** | `scripts/spike-error-classification.mjs` captured `-32000 Authentication required` and verified `auth_required`, `quota_hit`, `model_unavailable`, and `error` mappings.                                                                                                                                                                                                       |

## Key Engineering Decision Entering Milestone 1

- **Primary Engine Transport:** Use **`agy acp`** (JSON-RPC 2.0 over stdio) behind `IAgentEngineAdapter` because it natively provides:
  1. Interactive tool approval prompts (`session/request_permission`), satisfying **FR8** without `--dangerously-skip-permissions`.
  2. Native multi-root workspaces (`additionalDirectories` on `session/new`), satisfying **FR7**.
  3. Dynamic per-session `model` and `thought_level` (`low | medium | high | xhigh`) config options, satisfying **FR4**.
  4. Native live `usage_update` and terminal `usage` metrics, satisfying **FR11**.
- **Profile Isolation Strategy:** Each account receives an isolated profile root (`profiles/<accountId>`) passed via `HOME`, `XDG_CONFIG_HOME`, and `XDG_DATA_HOME` (`0700` permissions). Zero credentials are stored in SQLite or app logs.

**Gate 1 Verdict:** Cleared to proceed to **Milestone 1 (Steps 013–036)**.
