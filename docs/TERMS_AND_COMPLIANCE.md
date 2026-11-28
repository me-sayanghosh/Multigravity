# Antigravity Terms & Security Compliance Boundaries

> Milestone 0 (Step 002) verification against `Multi-Gravity PRD.pdf` and `https://antigravity.google/terms` (reviewed Nov 28, 2026).

## 1. Key Clauses from Google Antigravity Additional Terms of Service

From `https://antigravity.google/terms`:

1. **No unauthorized third-party token/API access**:
   > "You must not abuse, harm, interfere with, or disrupt the Service. This includes, but is not limited to, using the Service in connection with products not provided by us. Using third party software, tools, or services to access the Service (e.g. using OpenClaw with Antigravity OAuth) is a breach of this Agreement. Such actions may be grounds for suspension or termination of your Antigravity and/or Gemini CLI accounts."
2. **User responsibility for AI Agents**:
   - Users are solely responsible for actions/tasks performed by AI Agents, determining fitness for purpose, authorizing access to data/systems, and supervising production use.
3. **Interactions & Telemetry**:
   - Users can configure telemetry/data preferences in Antigravity settings. Even with Telemetry off, Google uses necessary data to provide the service, process feedback, and keep Antigravity safe.
4. **Third-party models**:
   - Selecting third-party models (e.g. Anthropic Claude) is subject to that provider's terms (e.g., Anthropic Commercial Terms).

## 2. Multi-Gravity Architectural Guardrails (Mandatory Invariants)

To respect Google's Terms and the PRD's Security, Privacy & Non-Goals sections:

| Rule                                           | Enforcement in Multi-Gravity                                                                                                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **No OAuth token extraction or reuse**         | Multi-Gravity NEVER reads, extracts, decrypts, copies, or replays Antigravity OAuth tokens outside `agy`. Each account authenticates via Google's own flow inside its isolated `agy` CLI profile.                              |
| **Official `agy` CLI subprocess only**         | All model/agent work is executed by launching the user-installed official `agy` binary (`agy acp` / `agy -p`), never by calling undocumented Google backend endpoints or proxying Google APIs.                                 |
| **No quota pooling or auto-rotation**          | Every task is strictly bound to the `account_id` selected by the user. When an account hits `quota_hit`, Multi-Gravity surfaces the status and NEVER reroutes or splits tasks across other accounts automatically.             |
| **User-owned accounts only**                   | Maximum 6 accounts, no credential sharing/reselling, no passwords stored anywhere in SQLite or app files.                                                                                                                      |
| **Credentials stay with engine / OS keychain** | SQLite (`accounts`, `tasks`, `messages`, etc.) stores only `account.id`, `label`, `profile_folder`, and `status`. Log redaction scrubs auth URLs, bearer strings, and API keys.                                                |
| **Local-first privacy**                        | Code, chats, diffs, and usage stay on the user's machine. Outbound network traffic is strictly: (a) `agy` <-> Google, and (b) when Remote Control is enabled, E2EE ciphertext to the relay. Zero content telemetry by default. |
| **Workspace & command safety**                 | Agents only access attached task folders (`editable` or `read-only` + `.gitignore` / task ignore lists). Risky commands always require user approval (local or authorized remote).                                             |

## 3. Open Legal Follow-Up Before Public Distribution

- Before shipping public installers (`v1.0.0`), confirm with legal/Terms updates on `https://antigravity.google/terms` and `https://discuss.ai.google.dev/c/antigravity/64` that running multiple user-owned `agy` CLI profiles locally via ACP/headless mode complies with current policy.
