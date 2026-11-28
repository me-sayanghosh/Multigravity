# Multi-Gravity Remote Control Protocol (`mg-e2ee-v1`)

> Status: P1 Normative Specification (Step 088)  
> Scope: End-to-End Encrypted communication between **Desktop Host** (`apps/desktop`), **Untrusted WebSocket Relay** (`apps/relay`), and **Mobile PWA Client** (`apps/pwa`).

---

## 1. Security Invariants & Architecture

1. **Zero Inbound Ports on Desktop:** Desktop ALWAYS opens an **outbound-only** TLS WebSocket (`wss://`) connection to the Relay. Desktop never binds an internet-facing or LAN listener for Relay traffic.
2. **Zero-Knowledge Blind Relay:** The Relay inspects only routing metadata (`roomId`, `fromDeviceId`, `toDeviceId`, connection IP for rate limiting, timestamps). The Relay NEVER sees account emails, labels, prompts, code diffs, workspace paths, file contents, or approval payloads.
3. **E2EE Key Isolation:** Long-term keypairs live only in Desktop SQLite/OS storage and Mobile IndexedDB/WebCrypto non-extractable keys (or encrypted local keystore unlocked by WebAuthn/PIN).
4. **Least-Privilege Remote Policy:** Mobile PWA is a remote-control companion, NEVER an admin console. Account lifecycle mutations, workspace root changes, device pairing/revocation, security setting edits, and approval bypassing are **hard-blocked server-side inside Desktop `RemoteBridge`**.

```
+-------------------+        outbound WSS         +-----------------+        WSS         +------------------+
|  Desktop Host     | ==========================> |   Blind Relay   | <================= |   Mobile PWA     |
|  (RemoteBridge)   |  {roomId, to, ciphertext}   |  (apps/relay)   |  {roomId, to, ...} | (WebCrypto E2EE) |
+-------------------+                             +-----------------+                    +------------------+
         ^                                                                                        ^
         | QR Code URL (#fragment holds public keys + single-use pairToken; never hits server)   |
         +----------------------------------------------------------------------------------------+
```

---

## 2. Cryptographic Primitives (`packages/crypto`)

All primitives use standard WebCrypto (`crypto.subtle`) / Node `node:crypto` APIs so `packages/crypto` executes identically in Node 22 (Desktop/Relay tests) and modern browsers (Mobile PWA):

| Purpose                  | Algorithm / Construction     | Parameters                                            |
| ------------------------ | ---------------------------- | ----------------------------------------------------- |
| Key Agreement            | **X25519** (Curve25519 ECDH) | 32-byte raw public keys                               |
| Identity Signing         | **Ed25519**                  | 32-byte public keys, 64-byte signatures               |
| Key Derivation           | **HKDF-SHA256**              | Distinct directional 256-bit keys                     |
| Authenticated Encryption | **AES-256-GCM**              | 96-bit deterministic counter nonce + 128-bit auth tag |
| Pairing Proof            | **HMAC-SHA256**              | Keyed by single-use `pairToken`                       |

### 2.1 Directional Subkey Derivation

Given:

- `sharedSecret = X25519(myPrivateKey, peerPublicKey)` (32 bytes)
- `salt = SHA256(utf8(roomId) || minPub(desktopX25519Pub, mobileX25519Pub) || maxPub(desktopX25519Pub, mobileX25519Pub))`

We derive two independent 256-bit AES-GCM keys via HKDF-SHA256:

- `k_d2m = HKDF(sharedSecret, salt, info = "mg-e2ee-v1:desktop->mobile", len = 32)`
- `k_m2d = HKDF(sharedSecret, salt, info = "mg-e2ee-v1:mobile->desktop", len = 32)`

### 2.2 Nonce Construction & AAD

To guarantee zero nonce collision across concurrent streams:

- `nonce` (12 bytes): `[directionByte (1B: 0x01 for d2m, 0x02 for m2d)] || [sessionEpochPrefix (3B)] || [seq (8B uint64 big-endian)]`
- **AAD (Additional Authenticated Data):** UTF-8 canonical string:
  `mg-e2ee-v1|${roomId}|${fromDeviceId}|${toDeviceId}|${direction}|${seq}`

Every encrypted payload is authenticated by AES-GCM over `AAD || ciphertext`. Any bit flip in routing IDs, direction, sequence number, or ciphertext fails GCM verification cleanly.

### 2.3 Replay Protection

Each receiver maintains a per-sender (`fromDeviceId`, `direction`) **64-message sliding replay bitmap** anchored at `highestSeq`:

- If `seq === 0` or `seq` already seen in the bitmap -> **REJECT (`REPLAY_DETECTED`)**.
- If `seq + 64 <= highestSeq` -> **REJECT (`STALE_SEQUENCE`)**.
- Only after AES-256-GCM verification succeeds is the replay window updated.

---

## 3. QR Pairing Handshake (`FR15`)

1. **Desktop Generates Pairing Bundle:**
   - Ephemeral single-use `pairToken` (32 random bytes, `base64url`, expires in 5 minutes).
   - Desktop's persistent `roomId` (`uuidv4`), `desktopId`, `desktopX25519Pub`, and `desktopEd25519Pub`.
   - Encodes QR URL:
     ```
     https://<pwa-origin>/pair#v=1&relay=<urlencoded-wss>&room=<roomId>&did=<desktopId>&dk=<dX25519>&dsk=<dEd25519>&pt=<pairToken>&exp=<epochMs>
     ```
   - **URL Fragment Security:** Everything after `#` stays client-side in the browser and is never transmitted over HTTP(S) to `<pwa-origin>` or the Relay.
2. **Mobile Sends `pair_request`:**
   - Mobile generates its own device keypair (`mobileId`, `mobileX25519`, `mobileEd25519`).
   - Mobile computes `sharedSecret` and directional keys (`k_m2d`, `k_d2m`).
   - Mobile signs a canonical pairing claim `msg = "pair|" + roomId + "|" + desktopId + "|" + mobileId + "|" + mobileX25519Pub + "|" + mobileEd25519Pub` with `Ed25519(mobileEd25519Priv)` AND computes `hmac = HMAC-SHA256(pairToken, msg)`.
   - Mobile sends encrypted `pair_request` via Relay carrying `{ deviceLabel, mobileX25519Pub, mobileEd25519Pub, signature, hmac }`.
3. **Desktop Verifies & Persists:**
   - Checks `pairToken` is active, unexpired, and unused; verifies `hmac` and `Ed25519` signature.
   - Immediately burns single-use `pairToken` (prevents second device hijacking the same QR).
   - Inserts record into SQLite `paired_devices` table (`id`, `label`, `public_key`, `signing_key`, `paired_at`, `session_ttl_ms`, `revoked = 0`).
   - Sends encrypted `pair_confirmed` with `sessionExpiresAt` and initial state `snapshot`.

---

## 4. Relay Wire Schema (`apps/relay`)

Relay messages are JSON frames over TLS WebSocket (`wss://`), capped at `1 MiB` per frame:

### 4.1 Control Frames (Client <-> Relay)

```json
// Desktop or Mobile registration on connect
{
  "type": "register",
  "roomId": "uuid",
  "deviceId": "uuid",
  "role": "desktop" | "mobile",
  "protocolVersion": 1
}

// Relay -> Client acknowledgement + room presence
{
  "type": "registered",
  "roomId": "uuid",
  "deviceId": "uuid",
  "desktopOnline": true,
  "lastSeenDesktopAt": 1732800000000
}

// Keepalive ping/pong (every 20s)
{ "type": "ping", "ts": 1732800000000 }
{ "type": "pong", "ts": 1732800000000 }

// Relay presence broadcast when desktop connects/disconnects
{
  "type": "presence",
  "roomId": "uuid",
  "desktopOnline": false,
  "lastSeenDesktopAt": 1732800005000
}
```

### 4.2 Blind Ciphertext Frame (`relay_frame`)

```json
{
  "type": "relay_frame",
  "roomId": "uuid",
  "fromDeviceId": "uuid",
  "toDeviceId": "uuid",
  "direction": "d2m" | "m2d",
  "seq": 42,
  "nonce": "<base64url-12B>",
  "ciphertext": "<base64url-nB>",
  "tag": "<base64url-16B>"
}
```

**Relay Enforcement Rules:**

- Desktop may send `relay_frame` with `toDeviceId` targeting a registered mobile device in the same `roomId`.
- Mobile may send `relay_frame` ONLY to `role: "desktop"` in the same `roomId` (mobile-to-mobile lateral forwarding is blocked).
- Rate limits: max `60 frames / 10s` per device, max `120 connections / minute` per IP.

---

## 5. Decrypted Application Payload Schema

Inside the AES-256-GCM ciphertext, payloads are UTF-8 JSON objects:

### 5.1 Mobile -> Desktop RPC Requests (`m2d`)

Every request contains `{ kind: "rpc_request", requestId: string, action: RemoteAction, payload: unknown, sentAt: number }`:

| `action`             | Payload                                                                                      | Security / Confirmation Rule                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_snapshot`       | `{}`                                                                                         | Returns accounts summary, attached folders, active task states, queue                                                                                                 |
| `list_tasks`         | `{ accountId }`                                                                              | Returns tasks belonging to `accountId`                                                                                                                                |
| `list_messages`      | `{ taskId, limit?, beforeSeq? }`                                                             | Returns redacted message stream for `taskId`                                                                                                                          |
| `list_queue`         | `{ accountId }`                                                                              | Returns FIFO queued items for `accountId`                                                                                                                             |
| `send_prompt`        | `{ accountId, prompt, taskId?, model?, effort?, folders? }`                                  | Folders MUST be pre-attached & within trusted roots; prompts matching destructive patterns (`rm -rf`, `sudo`, out-of-root path) require desktop/approval confirmation |
| `stop_task`          | `{ accountId }`                                                                              | Stops active turn cleanly                                                                                                                                             |
| `enqueue_task`       | `{ accountId, prompt, model?, effort?, folders? }`                                           | Queues task in per-account FIFO queue                                                                                                                                 |
| `reorder_queue`      | `{ accountId, orderedIds }`                                                                  | Reorders pending queue items                                                                                                                                          |
| `remove_queued_task` | `{ accountId, queueItemId }`                                                                 | Cancels a pending queue item                                                                                                                                          |
| `respond_approval`   | `{ accountId, approvalId, decision: "approve" \| "deny" \| "edit_command", editedCommand? }` | Never auto-skips approval; exact human decision required                                                                                                              |
| `get_diff`           | `{ taskId }`                                                                                 | Returns `ChangeSet` for task's editable worktree                                                                                                                      |
| `review_diff`        | `{ changeSetId, decision: "approved" \| "rejected" \| "changes_requested", comment? }`       | Applies/rejects/requests changes cleanly                                                                                                                              |
| `ping`               | `{}`                                                                                         | Application-level L7 liveness check                                                                                                                                   |

Desktop replies with `{ kind: "rpc_response", requestId: string, ok: boolean, data?: unknown, errorCode?: string, errorMessage?: string }`.

### 5.2 Desktop -> Mobile Push Events (`d2m`)

Every event contains `{ kind: "event", event: RemoteEventType, data: unknown, emittedAt: number }`:

- `snapshot`: Full sanitized desktop state (redacts tokens/secrets).
- `account_status`: `{ accountId, status }`
- `task_update`: `{ task }`
- `message_append`: `{ message }`
- `approval_request`: `{ accountId, taskId, approvalId, title, command?, riskLevel, reason }`
- `diff_updated`: `{ changeSet }`
- `usage_updated`: `{ snapshot: TokenMeterSnapshot }`
- `queue_updated`: `{ accountId, items }`
- `device_revoked`: `{ deviceId, reason }`

---

## 6. Remote Security Policy (Forbidden Actions Matrix)

`RemoteBridge` MUST reject the following RPC action names (and any equivalent parameters) **before** touching `AppCore`, returning `ok: false, errorCode: "FORBIDDEN_REMOTE_ACTION"`:

| Forbidden Action / Capability                                                              | Rationale                                                                                            |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `accounts:add`, `accounts:remove`, `accounts:reauth`, `accounts:rename`                    | Account credentials & profile isolation must happen interactively on Desktop                         |
| `folders:pick`, `folders:attach_new`, `folders:read_outside_root`, `folders:update_ignore` | Prevents remote privilege escalation into arbitrary host filesystem paths (`~/.ssh`, `/etc`, `.env`) |
| `devices:pair`, `devices:revoke`, `devices:update_ttl`                                     | Prevents remote persistence or locking out the Desktop owner                                         |
| `settings:update_security`, `settings:engine_path`                                         | Prevents tampering with CSP, binary paths, or approval policies                                      |
| `approval:skip`, `approval:auto_approve_all`                                               | Preserves human-in-the-loop safety gate (`FR6`, `FR18`)                                              |

Additionally:

- Any `send_prompt` or `enqueue_task` specifying folder paths NOT already bound as a registered `WorkspaceRoot` on the account, OR containing explicit traversal (`..`) / sensitive system prefixes (`/etc`, `/System`, `~/.ssh`), is rejected or held for explicit **Desktop local confirmation** before dispatching to `AppCore`.

---

## 7. Device Revocation & Session Expiry (`FR20`)

1. **Immediate Revocation:** User clicks **Revoke** in Desktop `PairedDevicesSettings` -> `PairedDeviceRepository.revoke(deviceId)` sets `revoked = 1` in SQLite.
2. `RemoteBridge` drops cached shared keys for `deviceId`, broadcasts nothing further to `deviceId`, and if `deviceId` later sends a frame, `RemoteBridge` ignores/rejects it with `DEVICE_REVOKED` and notifies the Relay to close that device's slot if needed.
3. **Session TTL Expiry:** Every paired device carries `sessionTtlMs` (default 7 days; user-configurable, e.g. 1h / 24h / 7d). Once `now > pairedAt + sessionTtlMs` (or `lastReverifiedAt + sessionTtlMs`), both Desktop `RemoteBridge` and Mobile PWA transition the session to `expired` and require re-pairing (desktop) / Passkey+PIN unlock + re-pair (mobile).

---

## 8. Threat Model Summary

| Threat Vector                    | Mitigation                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Compromised Relay Server**     | Relay sees only `roomId`, `deviceId`, `seq`, opaque ciphertext. AES-256-GCM confidentiality & integrity fail any tampering or inspection.     |
| **Passive Network Eavesdropper** | TLS (`wss://`) outer transport + E2EE AES-256-GCM inner envelope. Zero plaintext metadata on wire.                                            |
| **Replay / Frame Reordering**    | Per-device directional subkeys + deterministic counter nonces + authenticated AAD + 64-slot sliding sequence bitmap.                          |
| **Rogue QR Scan / MITM Pairing** | Single-use 256-bit `pairToken` inside `#fragment` + Ed25519 device key signature + HMAC binding proof burned upon first successful pair.      |
| **Lost or Stolen Mobile Phone**  | Desktop 1-click **Revoke Device** (`paired_devices.revoked = 1`) + Mobile Passkey (WebAuthn) / PIN local lock + auto-expiring `sessionTtlMs`. |
| **Remote Privilege Escalation**  | Server-side allowlist in `RemoteBridge` rejects account mutations, FS boundary changes, security setting edits, and approval skipping.        |
