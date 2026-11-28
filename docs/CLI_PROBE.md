# `agy` v1.5.19 CLI Probe Output

> Captured directly from `/Users/sayanghosh/.local/bin/agy` (`1.5.19`, `darwin_arm64`) in Step 005.

## Top-Level `agy --help`

Key flags relevant to Multi-Gravity:

- `--add-dir` (repeatable): Attach multiple workspace folders.
- `--model`: Model ID for session.
- `--effort`: `low | medium | high | xhigh | max`.
- `--mode`: `accept-edits | auto | plan`.
- `--input-format`: `text | stream-json` (multi-turn NDJSON on stdin; requires `--output-format stream-json`).
- `--output-format`: `text | json | stream-json`.
- `--json-schema`: Enforce structured output.
- `-c` / `--continue`, `-r` / `--resume` / `--conversation`: Resume conversation by ID.
- `--settings`: Ephemeral per-session JSON settings object or path (never persisted).
- `--sandbox`: Run in sandbox with terminal restrictions enabled.
- `--log-file`: Override CLI log file path.
- `--dangerously-skip-permissions`: Auto-approve (never enabled by default in Multi-Gravity).

Available subcommands:

- `acp`, `agent`/`agents`, `changelog`, `conversations` (`list`, `clean`), `help`, `install`, `mcp`, `mic-serve`, `models`, `plugin`/`plugins`, `remote-control` (`start`, `status`, `stop`), `update`.

## `agy acp --help` (Key Discovery)

`agy acp` exposes critical isolation & runtime flags:

- `--stdio` (default JSON-RPC transport)
- `--add-dir` (repeatable multi-root workspace support)
- `--app-data-dir` (default `antigravity-cli`) & `--cli_dir_name`
- `--gemini-dir` (default `.gemini`)
- `--login` (log in with Google interactively, then exit — ACP terminal auth)
- `--process-per-session` (serve each session from an isolated worker process)
- `--sandbox` (terminal restrictions)
- `--disable-telemetry`
- `--log-file` / `--cli_log_file`

## `agy models --help`

- `agy models` lists available models for the currently active profile/credentials.
