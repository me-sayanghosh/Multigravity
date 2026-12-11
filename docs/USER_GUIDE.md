# Multi-Gravity User Guide

## 1. Prerequisites & First Launch

1. Ensure the Google Antigravity CLI (`agy`, supported `>=1.5.19 <2.0.0`) is installed (`~/.local/bin/agy` or on `PATH`). If installed in a non-standard location, click **Having trouble signing in?** on the Welcome screen (or open **Accounts & Settings** with `⌘/Ctrl + ,` after signing in) to set a **Custom `agy` binary path**.
2. Launch Multi-Gravity Desktop. On a fresh installation (with zero saved accounts), the full-screen **Welcome to Multi-Gravity!** onboarding screen opens directly with **Continue with Google**, **Use Business Account**, and **Having trouble signing in?**.
3. Click **Continue with Google** (for personal `oauth-personal` Google AI Pro sign-in) or **Use Business Account** (for enterprise `oauth-business` sign-in). Multi-Gravity creates an isolated `0700` profile folder and redirects to your default browser to complete Google's OAuth flow. Once sign-in finishes, Multi-Gravity transitions directly into the centered **Antigravity Workspace** (`new-project`, `Ask anything, @ to mention, / for actions`, and the `Local` / `New Worktree` drawer).
4. To add more accounts (up to **6 parallel accounts**), open **Accounts & Settings** (`⌘/Ctrl + ,`), enter an optional label, choose **Google (Personal)** or **Business Account**, and click **Add & Sign In**. Each account remains isolated with zero tokens or passwords stored in SQLite.

## 2. Managing Parallel Tasks & Folders

- **Account Rail & Overview**: Switch accounts from the left rail or with `⌘/Ctrl + 1..6`, `↑/↓/Home/End`. Press `⌘/Ctrl + Shift + O` to view the live 6-account grid (`OverviewScreen`).
- **Attaching Folders, Files & Screenshots**: Click the **`+`** button in the composer (or drag and drop files, screenshots, or folders directly onto the composer; or paste screenshots/text with `⌘/Ctrl + V`):
  - **Editable**: Creates an isolated Git worktree branch (`mg/<account>/<taskId>`) so parallel accounts never corrupt each other or your working branch.
  - **Read-Only**: Blocks modifications inside the workspace editor and worktree applicator.
  - **Trust & Scan Warning**: First-time folders trigger the Workspace Trust dialog with file/size metrics and an option to remember trust or attach read-only.
  - **Ignore Rules**: Click `Ignore (...)` on any folder chip to add comma-separated patterns alongside `.gitignore`, `node_modules`, and `.git`.
  - **Screenshot Thumbnails & Text Snippets**: Pasted or dropped screenshots appear as `52×52` preview thumbnails above the composer divider (click to open lightbox preview). Pasted text over `12 KB` automatically attaches as a `pasted-text.txt` snippet chip.
- **Model & Thinking Effort Picker**: Click the model pill (`Gemini 4 Hydrogen Medium ⌄`) to open the cascading **Model → Thinking effort** menu (`Low`, `Medium`, `High`, `Extra High`), inspect plan-gated models (`Paid Pro`), or click **View Usage** to inspect task/account token breakdowns.
- **Local Permissions (`Request Review | Default | Auto | Turbo`)**: Click the permissions pill on the right of the composer to switch between **Request Review** (every command asks approval), **Default** (ask before sensitive operations), **Auto** (auto-approve safe in-root commands, pause on high risk), and **Turbo** (run all local commands without restrictions).
- **Approvals**: When paused by your permission policy, risky shell execution, file deletion, or out-of-root operations appear in the **Approval Needed** banner (`y` to approve, `n` to deny, or edit the command before approving).
- **Queues & Presets**: Enqueue follow-up prompts per account from `+ → Task Queue` (`Up`/`Down`/`Remove`), or save active multi-account folder/model setups in **Saved Workspace Presets** (`Open my 4 workspaces` in one click).

## 3. Diff Review, Code Editor & Export

- **Diff Review (`⌘/Ctrl + D`)**: Inspect worktree changes in offline Monaco Diff Editor (side-by-side or inline), approve & merge back, request changes, or reject.
- **Code Editor**: Click **Code Editor** in a task header to browse files across attached roots, edit editable worktree files with tabs, save changes, and refresh the live `ChangeSet` diff automatically.
- **Export Task History**: Use **Export MD** or **Export JSON** in the task header to save a secret-redacted transcript, optional diff summary, and token breakdown.

## 4. Mobile Companion (E2EE Relay or Direct Private / Tailscale Transport)

1. In **Accounts & Settings -> Remote Mobile Access & Paired Devices**, enter your Relay WebSocket URL (for example `wss://relay.multigravity.app`) and click **Connect Relay** — or configure an opt-in **Direct private or Tailscale IP** (`100.x.y.z`, RFC1918, `*.ts.net`, or `127.0.0.1`) to bypass the relay over private WireGuard/Tailscale links.
2. Click **Pair Mobile Device** to generate a single-use expiring QR code.
3. Scan the QR code with your phone (`apps/pwa`). The pairing keys travel strictly in the URL `#fragment` and never touch the relay server.
4. Set a 4–12 digit PIN (plus optional WebAuthn Passkey biometric unlock) to guard local mobile keys.
5. Configure **Session TTL** (`1 hour`, `24 hours`, `7 days`, `30 days`) or click **Revoke** at any time to disconnect the device immediately (`4003`), drop its keys, and remove its push subscription.

## 5. Keyboard Shortcuts (`⌘/Ctrl + /`)

| Shortcut             | Action                                            |
| -------------------- | ------------------------------------------------- |
| `⌘/Ctrl + 1..6`      | Switch to account 1 through 6                     |
| `↑ / ↓ / Home / End` | Navigate accounts in sidebar rail                 |
| `⌘/Ctrl + N`         | Start a New Conversation                          |
| `Alt + ← / →`        | Go Back or Forward between views                  |
| `⌘/Ctrl + Shift + O` | Open Multi-Account Overview                       |
| `⌘/Ctrl + ,`         | Open Accounts & Settings                          |
| `⌘/Ctrl + D`         | Review Diff for active task                       |
| `⌘/Ctrl + /`         | Toggle Keyboard Shortcuts cheatsheet              |
| `y / n`              | Approve or Reject pending action (outside inputs) |
| `Esc`                | Close modal or return to active task              |
