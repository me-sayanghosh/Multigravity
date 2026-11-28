# Antigravity CLI (`agy`) Engine Protocol Specification

> Milestone 0 (Step 003) specification derived from `Multi-Gravity PRD.pdf` and official Antigravity CLI documentation (`https://antigravity.google/docs/cli/reference.md`, `headless.md`, `acp.md`, `models.md`, `install.md`). Live binary behavior will be verified in Steps 004–011.

## 1. Binary Discovery & Installation

- **macOS / Linux default**: `~/.local/bin/agy`
- **Windows default**: `%LOCALAPPDATA%\agy\bin\agy.exe`
- **Official installer**:
  - macOS/Linux: `curl -fsSL https://antigravity.google/cli/install.sh | bash` (supports `-d, --dir <path>`)
  - Windows PowerShell: `irm https://antigravity.google/cli/install.ps1 | iex`
- **Version check**: `agy --version` (adapter pins tested major/minor range and warns on drift).

## 2. Two Engine Transport Modes Behind `IAgentEngineAdapter`

### Mode A: Agent Client Protocol (`agy acp`) — Primary Interactive Engine Candidate

- **Launch**: `agy acp [flags]` (JSON-RPC 2.0 over `stdin` / `stdout`).
- **Capabilities documented**:
  - Streaming agent responses, tool calls, and file diffs.
  - **Interactive permission requests** (`Allow` / `Deny`) honoring `settings.json` permission rules.
  - Session lifecycle: create, load, resume, list, close.
  - Multi-root workspace support (multiple attached folders).
  - Session options: Model selector and Thinking level (`Low`, `Medium`, `High`, `Extra`, `Max`).
  - Auth methods: `oauth-personal` (browser Google OAuth), `oauth-business`, `terminal-login`, `gemini-api-key`, `agent-platform`.

### Mode B: Headless Streaming NDJSON (`agy --input-format stream-json --output-format stream-json`)

- **Launch**: `agy --input-format stream-json --output-format stream-json [--model <id>] [--effort <level>] [--add-dir <path> ...] [--conversation <id>]`
- **Input events (`stdin`, 1 JSON object/line)**:
  ```json
  { "event": "user", "message": { "content": "..." } }
  ```
- **Output events (`stdout`, 1 JSON object/line)**:
  1. `init`: `{ "event": "init", "conversation_id": "...", "init": { "cwd": "...", "tools": [...], "permission_mode": "...", "model": "...", "agent": "..." } }`
  2. `step_update`: `{ "event": "step_update", "step_update": { "conversation_id": "...", "step_index": 0, "state": "ACTIVE|DONE", "step_type": "user_input|agent_response|tool|checkpoint", "tool_name": "...", "text_delta": "...", "duration_seconds": 0, "usage": {...}, "tool_info": {...}, "subagent_info": {...} } }`
  3. `result`: `{ "event": "result", "result": { "conversation_id": "...", "status": "SUCCESS|ERROR|...", "response": "...", "error": "...", "duration_seconds": 0, "num_turns": 1, "usage": { "input_tokens": 0, "output_tokens": 0, "thinking_tokens": 0, "cache_read_tokens": 0, "total_tokens": 0 } } }`
- **Note**: In `stream-json` input mode, `control_request` / `control_response` events terminate the session with exit code `2`; interactive approvals must therefore either use `agy acp` (preferred) or CLI permission hooks/modes verified in Steps 009–010.

## 3. Models & Effort Mapping

| Model Category                                                     | Supported Effort Levels          | Multi-Gravity Default                                        | CLI Mapping                          |
| ------------------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------ | ------------------------------------ |
| **Gemini 4 Hydrogen**                                              | `Low`, `Medium`, `High`, `Extra` | `Medium` (new task override; docs note model starts at High) | `Extra` -> `--effort xhigh`          |
| **Gemini 4 Neon**                                                  | `Low`, `Medium`, `High`, `Extra` | `Medium`                                                     | `Extra` -> `--effort xhigh`          |
| **Other adjustable Gemini models**                                 | `Low`, `Medium`, `High`          | `Medium`                                                     | `--effort low\|medium\|high`         |
| **Orchestrator models (Carbon, Argon, `gemini-pro-orchestrator`)** | Fixed (not adjustable)           | Fixed                                                        | Effort picker disabled + explanation |

- Per-account model discovery: run `agy models` (or ACP capability query) on sign-in; hide or disable models unavailable on that account's plan.

## 4. Profile Isolation Hypothesis (To Verify in Steps 006–007)

- CLI config lives under `~/.gemini/antigravity-cli/settings.json` and credentials in the OS keyring (`Apple Keychain` on macOS, `Secret Service/D-Bus` on Linux, `Credential Manager` on Windows).
- Milestone 0 will test whether overriding `HOME` / `XDG_CONFIG_HOME` / `USERPROFILE` / `APPDATA` per account isolates `agy` logins completely, or whether macOS Keychain shares a single `Antigravity CLI` entry unless isolated via keychain/user-data flags or fallback profile wrapper.
