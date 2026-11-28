# Hosting the Multi-Gravity Blind Relay (`apps/relay`)

The Multi-Gravity Relay is a stateless, zero-knowledge WebSocket + Web Push router (`apps/relay`). It inspects **zero plaintext payloads** — all desktop/mobile traffic is end-to-end encrypted (`mg-e2ee-v1`) using keys that never leave your desktop or paired mobile browser.

---

## 1. Docker Build & Local Healthcheck

From the repository root:

```bash
# Build production container
docker build -f apps/relay/Dockerfile -t multigravity-relay:latest .

# Run locally on port 8787
docker run --rm -p 8787:8787 multigravity-relay:latest

# Verify /healthz
curl -fsSL http://127.0.0.1:8787/healthz
```

Expected response:

```json
{ "status": "ok", "service": "multigravity-relay", "rooms": 0, "connections": 0 }
```

Or run directly with built workspace JS:

```bash
npm run build --workspace=@multigravity/shared && npm run build --workspace=@multigravity/relay
PORT=8787 HOST=127.0.0.1 node apps/relay/dist/index.js
```

---

## 2. Deploy to Fly.io

1. Install `flyctl` and authenticate (`fly auth login`).
2. From the repository root:
   ```bash
   fly launch --config apps/relay/fly.toml --dockerfile apps/relay/Dockerfile --copy-config
   fly deploy --config apps/relay/fly.toml --dockerfile apps/relay/Dockerfile
   ```
3. Verify `https://<your-app>.fly.dev/healthz` and set `wss://<your-app>.fly.dev` in Multi-Gravity Desktop under **Accounts -> Remote Mobile Access -> Relay WebSocket URL**.

---

## 3. Deploy to Google Cloud Run

1. Build & push container image:
   ```bash
   gcloud builds submit --config=- . <<'EOF'
   steps:
     - name: 'gcr.io/cloud-builders/docker'
       args: ['build', '-f', 'apps/relay/Dockerfile', '-t', 'gcr.io/$PROJECT_ID/multigravity-relay:latest', '.']
   images: ['gcr.io/$PROJECT_ID/multigravity-relay:latest']
   EOF
   ```
2. Update `PROJECT_ID` in `apps/relay/cloudrun.yaml` and apply:
   ```bash
   gcloud run services replace apps/relay/cloudrun.yaml --region=us-west1
   ```
3. Set the resulting `wss://<service-url>` inside Multi-Gravity Desktop before generating your QR pairing code.

---

## 4. Security Notes

- Always terminate **TLS (`wss://` / `https://`)** at Fly/Cloud Run/reverse proxy before exposing over public networks.
- Keep `minScale >= 1` (`auto_stop_machines = "off"` on Fly.io) so desktop outbound sockets stay persistently registered and Web Push subscriptions remain active.
- Desktop never opens inbound listening ports; disconnecting desktop cleanly shows `"Desktop offline (last seen ...)"` on paired mobile PWAs.
