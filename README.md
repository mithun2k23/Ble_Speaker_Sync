# ble_sync

A free, self-hosted, synced music player for a room full of phones, each
paired to its own Bluetooth speaker — no app to install, no ads, no
subscription, no account.

**Create a room → share the code → everyone opens the link → hit play.**

## Features
- Create a room (sets a **controller password**) or join one with just a **room code**.
- Anyone who knows the password becomes a **controller** (picks / plays / pauses the song); anyone else is a **listener** — stays perfectly in sync, no controls.
- Real-time sync over WebSockets: every phone measures its own clock offset from the server, then playback is scheduled to start at one shared future instant — not just "whenever the message arrives" — so every phone's own Bluetooth speaker starts together.
- Works over the open internet (frontend on GitHub Pages, backend wherever you deploy it) — not limited to one local Wi-Fi network.

## Stack
| Part | Tech |
|---|---|
| Backend | Python, FastAPI, WebSockets |
| Storage | In-memory rooms (no database) — simplest thing that works |
| Frontend | React, Vite |

## Run locally (Windows / macOS / Linux)
Requires Python 3.10+ and Node 20+.

```bash
# 1. backend (http://localhost:8000, interactive API docs at /docs)
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 2. frontend (http://localhost:5173, proxies /api, /music and /ws to :8000)
cd frontend
npm install
npm run dev
```
Windows shortcut: double-click `start-dev.bat`.

Drop songs (`.mp3` / `.m4a` / `.wav` / `.ogg`) into `backend/music`.

## Environment variables
- Backend (`backend/.env.example`): `CORS_ORIGINS`, `MUSIC_DIR`.
- Frontend (`frontend/.env.example`, only needed when frontend/backend are hosted **separately**): `VITE_API_URL`, `VITE_WS_URL`.

## Production — two ways to deploy

**Split (recommended — this is what `.github/workflows/deploy-pages.yml` already does):**
1. Frontend → **GitHub Pages**. The workflow builds and deploys `frontend/` automatically on every push to `main`.
2. Backend → any host that keeps a process alive for WebSockets — **Render**, Fly.io, or Railway all work (a static/serverless host does **not**, since it can't hold a persistent WebSocket connection).
3. In your repo's Settings → Secrets and variables → Actions → **Variables**, set `VITE_API_URL` and `VITE_WS_URL` to your backend's URL, so the next Pages build points at it. Set `CORS_ORIGINS` on the backend to your `https://<user>.github.io` origin.

**Single image (Docker), e.g. for your own PC/server:**
```bash
docker compose up --build
```
Builds the frontend and serves it + the API from one FastAPI process on `:8000`.

**Important — in-memory rooms:** rooms live only in server memory, so a backend restart/redeploy clears every room and code. There's nothing to persist here (no accounts, no history) — just create a fresh room if the server restarted mid-party.

## Architecture
```
backend/app/main.py    REST (create/get room, list/serve songs) + WebSocket /ws/{code}:
                       password auth -> controller/listener role, clock-sync
                       ping/pong, play/pause/seek broadcast to the room
backend/music/         shared song library
frontend/src/
  App.jsx              reads ?room=CODE from the URL, shows Home or Room
  pages/Home.jsx        create room (sets password) / join room (code + optional password)
  pages/Room.jsx        WebSocket client: clock sync, scheduled playback, controller vs listener UI
  lib/api.js            API_BASE / WS_BASE (same-origin in dev/Docker, absolute URLs when split-deployed)
v1-node-local-only/    the original Node.js + vanilla-JS version (local Wi-Fi only, no rooms/passwords) — kept for reference, not used by the above
```

### How the sync actually works
Each client runs a handful of round trips against the server to estimate its
own clock's offset from the server's clock (the same idea NTP uses), keeping
the lowest-latency sample as the most trustworthy one. When a controller
hits Play, the server broadcasts "start at serverTime T" with T about 1.2
seconds in the future. Each client converts that T into its own clock using
the measured offset and schedules `audio.play()` for that exact local
moment — which is what keeps multiple phones close to in-sync, rather than
each one just reacting to the message the instant it happens to arrive.

## Known limitations
- Rooms are in-memory — a server restart loses every room (see Production note above).
- The password is the only access control, and there's no rate-limiting on login attempts — treat it as a casual party password, not a real secret.
- Anyone who knows the password becomes a controller; there's no "demote" or single-fixed-host lock.
- Bluetooth speakers add their own small, inconsistent codec delay per model/brand — a Bluetooth hardware limitation, not something this app can fully correct.
- Songs come from the shared `backend/music` folder on the server — there's no per-user upload UI yet.

## Troubleshooting
- *WebSocket won't connect once deployed*: confirm `VITE_WS_URL` was set **at build time** (check the GitHub Actions run), and that the backend's `CORS_ORIGINS` includes your Pages URL.
- *"Room not found"*: the backend likely restarted/redeployed since the room was created — create a new one.
- *Audio won't start on a phone*: tap "Join Party" again — mobile browsers only allow audio playback right after a real tap.
- *No songs show up*: confirm files are actually inside `backend/music` (or the mounted `/music` volume in Docker) and have one of the supported extensions.
