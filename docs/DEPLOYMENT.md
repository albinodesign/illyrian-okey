# Deployment & Operations

ILLYRIAN OKEY ships as **one Node.js process** serving the Next.js UI, REST API and Socket.IO on a single port. It needs a persistent disk (for SQLite) and TLS (required for PWA install, clipboard, Web Share and secure cookies).

## 1. Requirements

- **Node.js 24 LTS recommended** (minimum 22.5 for built-in `node:sqlite`). Node 22 prints a harmless `ExperimentalWarning: SQLite is an experimental feature`.
- 512 MB RAM is ample for many private tables; each room is a few kB of JSON.
- A persistent volume mounted at `DATA_DIR` (default `./data`).
- A domain with HTTPS for production (Caddy, nginx + Let's Encrypt, or a platform load balancer).
- Outbound internet is not required at runtime: fonts, icons, sounds and scripts are all local.

## 2. Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` (`start` sets `production`) | Production mode enables Next optimised build + service-worker registration on the client. |
| `HOST` | `0.0.0.0` | Bind address. |
| `PORT` | `3000` | HTTP/WebSocket port. |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | Public URL embedded in metadata/OpenGraph at build time. Set before `npm run build` (Docker build arg). |
| `SESSION_SECRET` | generated & persisted once in `DATA_DIR/.session-secret` | **Set this explicitly in production** (≥ 32 chars, e.g. `openssl rand -base64 48`). Changing it invalidates all guest sessions. |
| `DATA_DIR` | `./data` | SQLite database (`illyrian-okey.sqlite`) + generated secret. |
| `COOKIE_SECURE` | `auto` | `auto`: `Secure` cookie when the request is HTTPS or `x-forwarded-proto=https`; `true`/`false` force. Keep `auto`/`true` in production. |
| `ALLOWED_ORIGINS` | empty | Extra origin allowlist for the handshake/API origin check beyond the request host (no CORS response headers are emitted; the web app is designed to be same-origin). |
| `HOST_TRANSFER_GRACE_MS` | `10000` | Host disconnect → transfer privileges. |
| `TURN_GRACE_MS` | `90000` | Disconnected player on turn → abandoned match (no auto-moves). |
| `LOBBY_SEAT_GRACE_MS` | `300000` | Disconnected lobby seat held before removal. |
| `ROOM_IDLE_TTL_MS` | `7200000` | Empty rooms removed after this idle time. |
| `SOCKET_PING_INTERVAL_MS` | `10000` | Socket.IO heartbeat; ping timeout = 1.5× interval (min 5 s). |
| `CLEANUP_INTERVAL_MS` | `60000` | Housekeeping sweep period (`.unref` timer). |
| `ILLYRIAN_TEST_DECK_FILE` | unset | **Test only.** Deterministic E2E decks. Never set in production. |

Copy `.env.example` as a starting point. Next.js also reads `.env` / `.env.production` from the working directory, or you can inject variables through systemd/Docker/your platform.

## 3. Build & run

```bash
npm ci
npm run build        # next build + dist-server/main.mjs
NODE_ENV=production SESSION_SECRET="$(openssl rand -base64 48)" NEXT_PUBLIC_APP_URL="https://okey.example.com" npm start
```

`npm run build` performs `next build` (with TypeScript checking) and bundles the server to `dist-server/main.mjs` via esbuild, externalising `node_modules` packages. `npm start` runs `node dist-server/main.mjs`.

The server handles `SIGINT`/`SIGTERM`: stops accepting new work, closes Socket.IO and timers, closes SQLite, exits cleanly.

## 4. Reverse proxy & TLS (nginx example)

Socket.IO uses HTTP long-polling followed by a WebSocket upgrade on `/socket.io/`. Forward both `/socket.io/` and normal HTTP to the Node process and preserve the `Host` header (same-origin checks compare `Origin` with `Host`). Forward `X-Forwarded-Proto` so `COOKIE_SECURE=auto` marks cookies `Secure`.

```nginx
server {
  listen 443 ssl http2;
  server_name okey.example.com;

  ssl_certificate     /etc/letsencrypt/live/okey.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/okey.example.com/privkey.pem;

  client_max_body_size 64k;

  location /socket.io/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 75s;   # > heartbeat interval + timeout
    proxy_send_timeout 75s;
  }

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}

server {
  listen 80;
  server_name okey.example.com;
  return 301 https://$host$request_uri;
}
```

Caddy equivalent is simply `okey.example.com { reverse_proxy 127.0.0.1:3000 }` (Caddy forwards WebSocket upgrades and `X-Forwarded-Proto` automatically).

**Do not** put a CDN or proxy in front that buffers `/socket.io/` responses or strips `Upgrade`/`Connection` headers. If a platform terminates WebSockets, Socket.IO falls back to long-polling, which still works but is less efficient.

## 5. systemd unit

```ini
[Unit]
Description=ILLYRIAN OKEY
After=network.target

[Service]
Type=simple
User=okey
Group=okey
WorkingDirectory=/opt/illyrian-okey
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
Environment=DATA_DIR=/var/lib/illyrian-okey
Environment=NEXT_PUBLIC_APP_URL=https://okey.example.com
Environment=COOKIE_SECURE=auto
EnvironmentFile=/etc/illyrian-okey.env   # SESSION_SECRET=...
ExecStart=/usr/bin/node dist-server/main.mjs
Restart=on-failure
RestartSec=2
TimeoutStopSec=15
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/illyrian-okey
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

Ensure `/var/lib/illyrian-okey` exists and is owned by `okey`. Put `SESSION_SECRET` in `/etc/illyrian-okey.env` with mode `0600`.

## 5b. One-click cloud platforms (Render / Railway)

**Why not Vercel?** ILLYRIAN OKEY needs a long-lived Node process for Socket.IO WebSockets, server-side timers for reconnection/forfeit handling, and a writable disk for SQLite snapshots. Vercel Functions are serverless and ephemeral; deploying this architecture there would break realtime multiplayer. Use a container host instead.

### Render (genuinely free, recommended)

1. Push this repository to GitHub (already at `https://github.com/albinodesign/illyrian-okey`).
2. Open `https://render.com/deploy?repo=https://github.com/albinodesign/illyrian-okey` and sign in with GitHub (free Render account; **no credit card required** for the free web-service plan).
3. Render reads `render.yaml` and creates the native Node web service `illyrian-okey` in Frankfurt, running `npm ci && npm run build` then `npm start`, with a generated `SESSION_SECRET` and health check `/api/health`.
4. Once live, share the `https://<service>.onrender.com` URL. For PWA installation and correct OpenGraph metadata, set `NEXT_PUBLIC_APP_URL` to that URL and trigger a manual redeploy (invite links themselves always use the current browser origin, so the game works before this step too).

Free-plan behaviour and what to expect:

- **Cold start:** the service sleeps after ~15 minutes without traffic. Opening the URL wakes it; the first request can take ~30–60 seconds. Open the link a minute before game night, then share it.
- **During play:** an active Socket.IO WebSocket keeps the instance awake and connected, so a live game night is stable. Reconnection after refresh/app switch works while the service is awake.
- **Ephemeral data:** free instances have no persistent disk. If everyone leaves for 15+ minutes, the service sleeps and in-memory/room SQLite state is lost; also lost on redeploy. For occasional casual play this is fine — start a fresh lobby each session. Finished-match history is not permanent on the free plan.
- **Permanent/always-on:** switch the service to Starter and add a persistent disk mounted at `/data`, then set `DATA_DIR=/data` and redeploy. With a disk, SQLite snapshots and match records survive restarts/deploys, and there is no cold start.
- **Do not use Vercel:** serverless functions cannot host this Socket.IO long-lived process + SQLite model.
- **Do not use a Cloudflare Quick Tunnel as production hosting:** it is only a temporary tunnel through your Mac. A free Quick Tunnel URL dies when the Mac sleeps, restarts or `cloudflared` stops — this is expected, not a bug in the game.

### Railway

1. Create a new Railway project → **Deploy from GitHub repo** → `albinodesign/illyrian-okey`. `railway.json` selects the Dockerfile builder, single replica, health check `/api/health` and on-failure restarts.
2. Add a **Volume** mounted at `/data`.
3. Set variables: `SESSION_SECRET` (random 32+ chars), `DATA_DIR=/data`, `COOKIE_SECURE=auto`, `NEXT_PUBLIC_APP_URL=https://<your-domain>`.
4. Generate a domain under Settings → Networking.

Railway keeps the container always-on with persistent storage (usage falls under its trial/Hobby credit; check current pricing). Both platforms terminate TLS and forward `X-Forwarded-Proto: https`, so `COOKIE_SECURE=auto` marks cookies `Secure`.

### Ephemeral public demo without an account

For a quick “play tonight” URL while your own computer stays awake, run the production server locally and expose it through a Cloudflare Quick Tunnel:

```bash
NODE_ENV=production PORT=3000 HOST=127.0.0.1 COOKIE_SECURE=auto npm start
# in a second terminal:
cloudflared tunnel --url http://127.0.0.1:3000
```

Cloudflare prints a temporary `https://<random>.trycloudflare.com` URL with working WebSockets and TLS. The URL and game exist only while both processes (and the computer) stay running. This is ideal for a private game night, not for a permanent link.

## 6. Docker

A multi-stage `Dockerfile` and `.dockerignore` are included (Node 24 slim, non-root user, `/data` volume, healthcheck using `fetch` against `/api/health`). Docker was not available in the development environment, so the image build itself is unverified here; the commands mirror the tested local production build.

```bash
docker build --build-arg NEXT_PUBLIC_APP_URL=https://okey.example.com -t illyrian-okey .
docker run -d --name illyrian-okey \
  -p 127.0.0.1:3000:3000 \
  -e SESSION_SECRET="$(openssl rand -base64 48)" \
  -e NEXT_PUBLIC_APP_URL=https://okey.example.com \
  -v illyrian-okey-data:/data \
  illyrian-okey
```

Terminate TLS at a reverse proxy (Caddy/nginx/Traefik) in front of the container, or configure your platform's TLS load balancer. Ensure WebSocket upgrades and `X-Forwarded-Proto` are passed.

## 7. Health checks & monitoring

- **Liveness/readiness:** `GET /api/health` → `200 {status:"ok", service:"illyrian-okey", version, uptimeSec, rooms, activeGames}`. Use it for container/orchestrator checks and uptime monitors.
- **Public stats:** `GET /api/stats` → `{onlinePlayers, activeRooms, gamesInProgress}` (also broadcast over Socket.IO `stats:update`).
- **Logs:** structured-enough stdout/stderr lines prefixed `[server]`, `[store]`, `[roomManager]`, `[socket]`, `[http]`. Errors are logged without hands, stock or session tokens. Collect with journald/Docker logs/your platform.
- **Recommended alerts:** `/api/health` non-200, process restarts, disk usage on `DATA_DIR`, high socket connect-error rate.
- **Graceful restart:** active rooms are snapshotted to SQLite on every mutation; after a restart, `RoomManager` reloads rooms, re-arms timers and clients auto-reconnect via Socket.IO to the same seats (see `docs/ARCHITECTURE.md` §9 and the SQLite restart integration test).

## 8. Data, backup & retention

SQLite file: `DATA_DIR/illyrian-okey.sqlite` (+ `-wal`/`-shm` files while running). Contains room snapshots (including in-progress hands and guest IDs) and finished match records. It does **not** contain passwords, emails or payment data.

- Back up with `sqlite3 illyrian-okey.sqlite ".backup '/backups/okey-$(date +%F).sqlite'"` or snapshot the volume while the service is stopped (WAL checkpoint on clean shutdown).
- Restoring a database restores lobby/finished rooms and in-progress matches; guest cookies remain valid only if `SESSION_SECRET` / `DATA_DIR/.session-secret` is restored too.
- Completed matches are never auto-deleted from `matches`; prune periodically if desired (`DELETE FROM matches WHERE finished_at < ...`).
- In-progress/empty rooms are deleted by the idle sweep after `ROOM_IDLE_TTL_MS` (2 h default).

## 9. Scaling notes

The current architecture is **single-instance**: rooms, sockets, rate-limit buckets and timer state live in one Node process. Do not run multiple replicas behind a load balancer against the same SQLite file expecting a shared table — players in a room would land on different processes.

If horizontal scale becomes necessary:

1. Move room state/coordination to a shared store (e.g. Redis with Lua/transactions or PostgreSQL with row locks) or route each room to a sticky owner instance via consistent hashing.
2. Add `@socket.io/redis-adapter` (with sticky sessions or WebSocket-only transport) so broadcasts and presence spans instances.
3. Move rate-limit buckets to Redis.
4. Keep SQLite/Postgres for match history; add a real Postgres store behind `RoomStore`/a new RoomRepository if relational reporting is needed.

For a private-table social game, one well-provisioned process handles thousands of concurrent sockets comfortably; vertical scaling and the documented timeouts are sufficient for typical use.

## 10. PWA & HTTPS checklist

- [ ] Served over HTTPS (required for install prompt, service worker, Web Share, modern clipboard).
- [ ] `NEXT_PUBLIC_APP_URL` set to the HTTPS origin before building (metadata/OG URLs).
- [ ] `/manifest.webmanifest`, `/sw.js`, `/icons/*`, `/offline` reachable without authentication.
- [ ] Reverse proxy forwards `X-Forwarded-Proto: https` (or set `COOKIE_SECURE=true`) so the cookie carries `Secure`.
- [ ] `SESSION_SECRET` injected from a secret manager and backed up.
- [ ] `ILLYRIAN_TEST_DECK_FILE` **not** set.
- [ ] Healthcheck configured; `DATA_DIR` on a persistent volume and included in backups.
- [ ] WebSocket upgrade headers and timeouts configured at the proxy.

## 11. Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| Socket connects then immediately `SESSION_REQUIRED` | Cookies blocked or wrong host/origin. Ensure the app is opened at the same host as `NEXT_PUBLIC_APP_URL`/proxy; third-party cookie blocking does not apply to first-party usage. Check `COOKIE_SECURE` matches your scheme (`false` only for local HTTP testing). |
| “Origin not allowed” / handshake rejected | `Origin` host ≠ `Host` header (proxy rewrote Host). Preserve the Host header; keep the web app and Socket.IO same-origin (see `ALLOWED_ORIGINS` note above). |
| Long-polling works but WebSocket fails | Proxy missing `Upgrade`/`Connection` headers, buffering enabled, or read timeout too short. See nginx config above. |
| `Could not find a production build in '.next'` | Run `npm run build` immediately before `npm start`; do not run dev mode in the same working directory after building. |
| `EADDRINUSE` | Another process uses `PORT`; choose another or stop it. |
| Invite link points to localhost | Set `NEXT_PUBLIC_APP_URL` at build time; invite links themselves are generated from the browser origin at runtime, so serve behind the public domain. |
| Clipboard copy silently fails over LAN HTTP | Browser requires HTTPS/localhost; app falls back to `execCommand('copy')`/Web Share where available. Use HTTPS for production. |
| SQLite warning on startup | Node 22 experimental warning for `node:sqlite`; harmless. Node 24 LTS removes it. |
