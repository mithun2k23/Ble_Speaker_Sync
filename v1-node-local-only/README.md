# ble_sync

Free, self-hosted, synced music player for a room full of phones each paired
to their own Bluetooth speaker. No app to install, no ads, no subscription —
just a website every phone opens in its browser.

## How it works

- One computer (e.g. this PC) runs the server.
- Every phone connects to that PC's Wi-Fi address and opens the page in its
  browser — Chrome on Android, Safari on iPhone, doesn't matter.
- Each phone stays paired to its own Bluetooth speaker exactly like normal —
  the browser just plays audio through whatever output is already selected.
- The server is the single clock everyone agrees on. Every phone does a
  quick round-trip timing handshake to measure its own clock's offset from
  the server, then schedules playback to start at an exact shared moment.
- Hitting Play on any phone tells the server "start in ~1.2 seconds," which
  gives every other phone enough time to schedule precisely.

## Setup

1. Install Node.js (v18+) if you don't have it: https://nodejs.org
2. Open a terminal in this folder and run:
   ```
   npm install
   npm start
   ```
3. The terminal will print a LAN URL, e.g. `http://192.168.1.23:3000`.
   (If it doesn't detect one, run `ipconfig`, find your IPv4 Address under
   your Wi-Fi adapter, and use `http://<that address>:3000`.)
4. Drop your song files (`.mp3`, `.m4a`, `.wav`, `.ogg`) into the `music`
   folder.
5. Make sure the PC and every phone are on the **same Wi-Fi network**.
6. On each phone: open the LAN URL, tap "Join Party" once (this unlocks
   audio playback on mobile browsers), pick the song, and tap Play on any
   one phone — all of them will start together.

## Notes / known limits

- All phones must be on the same Wi-Fi network as the PC (this is a LAN
  app, not an internet service — that's what keeps it free and ad-free).
- Bluetooth speakers themselves add a small amount of codec delay, and it's
  not identical across speaker models/brands — a little drift between
  speakers is normal and is a Bluetooth hardware limitation, not a bug in
  this app.
- Any phone can tap Play/Pause — there's no locked-down "host" vs "guest"
  role yet, by design, to keep this simple for a family gathering.
- To make this reachable without everyone being on the same Wi-Fi (e.g.
  hosting it on the internet instead of your home network), you'd deploy
  `server.js` to a small always-on host — ask if you want that version.

## Project structure

```
ble_sync/
  server.js        <- Node.js server: serves the page, keeps the shared clock/state
  package.json
  public/
    index.html      <- the page every phone opens
    style.css
    app.js          <- clock sync + scheduled playback logic
  music/            <- put your song files here
```
