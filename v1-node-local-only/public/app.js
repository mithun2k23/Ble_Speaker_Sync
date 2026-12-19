// ---- elements ----
const unlockScreen = document.getElementById('unlock-screen');
const mainScreen = document.getElementById('main-screen');
const joinBtn = document.getElementById('joinBtn');
const statusEl = document.getElementById('status');
const songSelect = document.getElementById('songSelect');
const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const syncInfo = document.getElementById('syncInfo');
const nowPlayingEl = document.getElementById('nowPlaying');
const player = document.getElementById('player');

// ---- clock sync state ----
let clockOffset = 0;   // serverTime ~= Date.now() + clockOffset
let bestRtt = Infinity;
let synced = false;

let ws;
let currentSong = null;
let scheduledTimer = null;

function connect() {
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  ws = new WebSocket(proto + location.host);

  ws.onopen = () => {
    setStatus('connected — syncing clock…', false);
    syncClock();
    loadSongs();
  };

  ws.onclose = () => {
    setStatus('disconnected — reconnecting…', true);
    setTimeout(connect, 1500);
  };

  ws.onerror = () => setStatus('connection error', true);

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    handleMessage(msg);
  };
}

function setStatus(text, bad) {
  statusEl.textContent = text;
  statusEl.classList.toggle('bad', !!bad);
}

// --- clock sync: several round trips, keep the lowest-latency sample ---
function syncClock(rounds = 8) {
  let done = 0;
  const onMsg = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type !== 'pong') return;
    const clientRecvTime = Date.now();
    const rtt = clientRecvTime - msg.clientSendTime;
    const offset = msg.serverTime - (msg.clientSendTime + rtt / 2);
    if (rtt < bestRtt) {
      bestRtt = rtt;
      clockOffset = offset;
    }
    done++;
    syncInfo.textContent = `sync offset: ${Math.round(clockOffset)}ms, best rtt: ${Math.round(bestRtt)}ms`;
    if (done < rounds) {
      setTimeout(pingOnce, 150);
    } else {
      synced = true;
      setStatus('synced ✓', false);
    }
  };
  ws.addEventListener('message', onMsg);
  function pingOnce() {
    ws.send(JSON.stringify({ type: 'ping', clientSendTime: Date.now() }));
  }
  pingOnce();
}

function serverNow() {
  return Date.now() + clockOffset;
}

async function loadSongs() {
  const res = await fetch('/api/songs');
  const songs = await res.json();
  songSelect.innerHTML = '';
  if (songs.length === 0) {
    const opt = document.createElement('option');
    opt.textContent = 'No songs yet — drop files in /music folder';
    songSelect.appendChild(opt);
    return;
  }
  songs.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    songSelect.appendChild(opt);
  });
}

songSelect.addEventListener('change', () => {
  ws.send(JSON.stringify({ type: 'host:selectSong', song: songSelect.value }));
});

playBtn.addEventListener('click', () => {
  const song = songSelect.value;
  if (!song) return;
  ws.send(JSON.stringify({ type: 'host:selectSong', song }));
  ws.send(JSON.stringify({ type: 'host:play', position: player.currentTime || 0 }));
});

pauseBtn.addEventListener('click', () => {
  ws.send(JSON.stringify({ type: 'host:pause' }));
});

function handleMessage(msg) {
  if (msg.type === 'state') {
    if (msg.song && msg.song !== currentSong) {
      loadSong(msg.song);
    }
    if (msg.song) {
      songSelect.value = msg.song;
      nowPlayingEl.textContent = 'Now playing: ' + msg.song;
    }
    if (!msg.playing) {
      player.pause();
      player.currentTime = msg.position || 0;
    }
  }

  if (msg.type === 'play') {
    if (msg.song !== currentSong) loadSong(msg.song, () => schedulePlay(msg));
    else schedulePlay(msg);
    nowPlayingEl.textContent = 'Now playing: ' + msg.song;
  }

  if (msg.type === 'pause') {
    if (scheduledTimer) clearTimeout(scheduledTimer);
    player.pause();
    player.currentTime = msg.position || 0;
  }
}

function loadSong(name, cb) {
  currentSong = name;
  player.src = '/music/' + encodeURIComponent(name);
  player.load();
  if (cb) {
    player.oncanplaythrough = cb;
  }
}

function schedulePlay(msg) {
  if (scheduledTimer) clearTimeout(scheduledTimer);
  player.currentTime = msg.position || 0;

  const targetClientTime = msg.startAt - clockOffset; // convert server time -> local Date.now() equivalent
  const delay = targetClientTime - Date.now();

  if (delay <= 0) {
    player.play().catch(() => {});
  } else {
    scheduledTimer = setTimeout(() => {
      player.play().catch(() => {});
    }, delay);
  }
}

// --- unlock audio with a user gesture (required by mobile browsers), then connect ---
joinBtn.addEventListener('click', () => {
  player.play().then(() => player.pause()).catch(() => {});
  unlockScreen.classList.add('hidden');
  mainScreen.classList.remove('hidden');
  connect();
});
