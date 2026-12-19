// ble_sync server
// One phone/PC runs this, everyone else just opens the URL in their browser.
// Each phone stays paired to its own Bluetooth speaker as normal -- the browser
// plays audio through whatever output the phone currently has selected.

const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const fs = require('fs');
const os = require('os');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const MUSIC_DIR = path.join(__dirname, 'music');

app.use(express.static(path.join(__dirname, 'public')));
app.use('/music', express.static(MUSIC_DIR));

app.get('/api/songs', (req, res) => {
  const files = fs.existsSync(MUSIC_DIR)
    ? fs.readdirSync(MUSIC_DIR).filter(f => /\.(mp3|m4a|wav|ogg)$/i.test(f))
    : [];
  res.json(files);
});

// ---- shared playback state (server is the single source of truth) ----
let state = {
  song: null,
  playing: false,
  anchorServerTime: Date.now(), // server clock time at which anchorPosition was true
  anchorPosition: 0,            // song position (seconds) at anchorServerTime
};

const now = () => Date.now();

function currentPosition() {
  if (!state.playing) return state.anchorPosition;
  return state.anchorPosition + (now() - state.anchorServerTime) / 1000;
}

function broadcast(msg) {
  const data = JSON.stringify(msg);
  wss.clients.forEach(c => {
    if (c.readyState === 1) c.send(data);
  });
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({
    type: 'state',
    song: state.song,
    playing: state.playing,
    position: currentPosition(),
    serverTime: now(),
  }));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    // --- clock sync: client pings, server stamps its own time on the reply ---
    if (msg.type === 'ping') {
      ws.send(JSON.stringify({
        type: 'pong',
        clientSendTime: msg.clientSendTime,
        serverTime: now(),
      }));
      return;
    }

    // --- host actions: any connected client can act as host for simplicity ---
    if (msg.type === 'host:selectSong') {
      state.song = msg.song;
      state.playing = false;
      state.anchorPosition = 0;
      state.anchorServerTime = now();
      broadcast({ type: 'state', song: state.song, playing: false, position: 0, serverTime: now() });
    }

    if (msg.type === 'host:play') {
      const startAt = now() + 1200; // give every phone 1.2s to schedule precisely
      state.playing = true;
      state.anchorPosition = typeof msg.position === 'number' ? msg.position : currentPosition();
      state.anchorServerTime = startAt;
      broadcast({ type: 'play', song: state.song, startAt, position: state.anchorPosition });
    }

    if (msg.type === 'host:pause') {
      state.anchorPosition = currentPosition();
      state.playing = false;
      state.anchorServerTime = now();
      broadcast({ type: 'pause', position: state.anchorPosition });
    }

    if (msg.type === 'host:seek') {
      state.anchorPosition = msg.position;
      state.anchorServerTime = now();
      broadcast({ type: 'state', song: state.song, playing: state.playing, position: state.anchorPosition, serverTime: now() });
    }
  });
});

function localIPs() {
  const nets = os.networkInterfaces();
  const out = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\nble_sync running.`);
  console.log(`On THIS PC:        http://localhost:${PORT}`);
  const ips = localIPs();
  if (ips.length) {
    console.log(`On phones (same Wi-Fi as this PC):`);
    ips.forEach(ip => console.log(`                   http://${ip}:${PORT}`));
  } else {
    console.log(`Could not detect a LAN IP -- run "ipconfig" and use your IPv4 address.`);
  }
  console.log(`\nDrop .mp3/.m4a/.wav/.ogg files into the "music" folder, then refresh the page.\n`);
});
