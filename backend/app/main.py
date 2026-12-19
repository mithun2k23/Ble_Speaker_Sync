"""
ble_sync backend.

A "room" is a live party: a short join code anyone can share, plus a
password that whoever knows it can use to become a controller (pick /
play / pause the song). Everyone else who joins without the password is
a listener -- they stay in perfect sync but can't touch playback.

Rooms live in memory only (see README "Known limitations") -- there is
no database, which keeps this simple for a hobby project. A restart of
this process clears every room.
"""

import os
import secrets
import string
import time
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

APP_DIR = Path(__file__).resolve().parent.parent
MUSIC_DIR = Path(os.environ.get("MUSIC_DIR", APP_DIR / "music"))
MUSIC_DIR.mkdir(parents=True, exist_ok=True)
FRONTEND_DIST = os.environ.get("FRONTEND_DIST")
CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "*").split(",")

app = FastAPI(title="ble_sync")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def now_ms() -> int:
    return int(time.time() * 1000)


def gen_code(length: int = 5) -> str:
    # Drop visually-confusable characters (0/O, 1/I) so codes are easy to read aloud / retype.
    alphabet = "".join(c for c in string.ascii_uppercase + string.digits if c not in "0O1I")
    return "".join(secrets.choice(alphabet) for _ in range(length))


class Room:
    def __init__(self, code: str, password: str):
        self.code = code
        self.password = password
        self.song: Optional[str] = None
        self.playing = False
        self.anchor_server_time = now_ms()
        self.anchor_position = 0.0
        self.clients: set[WebSocket] = set()

    def current_position(self) -> float:
        if not self.playing:
            return self.anchor_position
        # Clamp to 0: if playback is scheduled to start slightly in the future
        # (see host:play's 1.2s lead time) and someone pauses before that
        # moment arrives, don't report a negative position.
        return max(0.0, self.anchor_position + (now_ms() - self.anchor_server_time) / 1000)

    def state_message(self) -> dict:
        return {
            "type": "state",
            "song": self.song,
            "playing": self.playing,
            "position": self.current_position(),
            "serverTime": now_ms(),
        }


rooms: dict[str, Room] = {}


class CreateRoomRequest(BaseModel):
    password: str


@app.post("/api/rooms")
def create_room(req: CreateRoomRequest):
    if not req.password or len(req.password) < 3:
        raise HTTPException(400, "Password must be at least 3 characters.")
    for _ in range(10):
        code = gen_code()
        if code not in rooms:
            break
    else:
        raise HTTPException(500, "Could not allocate a room code -- try again.")
    rooms[code] = Room(code, req.password)
    return {"code": code}


@app.get("/api/rooms/{code}")
def get_room(code: str):
    room = rooms.get(code.upper())
    if not room:
        raise HTTPException(404, "Room not found. It may have expired when the server restarted.")
    return {"code": room.code, "song": room.song, "playing": room.playing}


@app.get("/api/songs")
def list_songs():
    exts = {".mp3", ".m4a", ".wav", ".ogg"}
    return sorted(f.name for f in MUSIC_DIR.iterdir() if f.suffix.lower() in exts)


@app.get("/music/{filename}")
def get_song(filename: str):
    path = MUSIC_DIR / filename
    if not path.is_file():
        raise HTTPException(404, "Song not found.")
    return FileResponse(path)


async def broadcast(room: Room, message: dict):
    dead = []
    for client in room.clients:
        try:
            await client.send_json(message)
        except Exception:
            dead.append(client)
    for d in dead:
        room.clients.discard(d)


@app.websocket("/ws/{code}")
async def room_socket(ws: WebSocket, code: str):
    code = code.upper()
    room = rooms.get(code)
    if not room:
        await ws.close(code=4404)
        return

    await ws.accept()
    room.clients.add(ws)
    is_controller = False

    try:
        await ws.send_json(room.state_message())

        while True:
            msg = await ws.receive_json()
            mtype = msg.get("type")

            if mtype == "auth":
                is_controller = secrets.compare_digest(str(msg.get("password", "")), room.password)
                await ws.send_json({"type": "auth", "controller": is_controller})
                continue

            if mtype == "ping":
                await ws.send_json({
                    "type": "pong",
                    "clientSendTime": msg.get("clientSendTime"),
                    "serverTime": now_ms(),
                })
                continue

            if not is_controller:
                continue  # listeners can't touch playback

            if mtype == "host:selectSong":
                room.song = msg.get("song")
                room.playing = False
                room.anchor_position = 0
                room.anchor_server_time = now_ms()
                await broadcast(room, room.state_message())

            elif mtype == "host:play":
                start_at = now_ms() + 1200  # give every phone time to schedule precisely
                room.playing = True
                room.anchor_position = msg.get("position", room.current_position())
                room.anchor_server_time = start_at
                await broadcast(room, {
                    "type": "play", "song": room.song,
                    "startAt": start_at, "position": room.anchor_position,
                })

            elif mtype == "host:pause":
                room.anchor_position = room.current_position()
                room.playing = False
                room.anchor_server_time = now_ms()
                await broadcast(room, {"type": "pause", "position": room.anchor_position})

            elif mtype == "host:seek":
                room.anchor_position = msg.get("position", 0)
                room.anchor_server_time = now_ms()
                await broadcast(room, room.state_message())

    except WebSocketDisconnect:
        pass
    finally:
        room.clients.discard(ws)


# --- serve the built frontend in production (single-image / Docker deploy) ---
if FRONTEND_DIST and Path(FRONTEND_DIST).is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
