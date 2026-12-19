import React, { useEffect, useRef, useState } from "react";
import { API_BASE, WS_BASE } from "../lib/api.js";

export default function Room({ code, onLeave }) {
  const [joined, setJoined] = useState(false);
  const [status, setStatus] = useState("not connected");
  const [isController, setIsController] = useState(false);
  const [songs, setSongs] = useState([]);
  const [selectedSong, setSelectedSong] = useState("");
  const [nowPlaying, setNowPlaying] = useState("");
  const [error, setError] = useState("");

  const audioRef = useRef(null);
  const wsRef = useRef(null);
  const clockOffsetRef = useRef(0);
  const bestRttRef = useRef(Infinity);
  const currentSongRef = useRef(null);
  const scheduledTimerRef = useRef(null);

  function unlockAndJoin() {
    const audio = audioRef.current;
    // Mobile browsers only allow audio playback after a real user gesture.
    // This silent play+pause "unlocks" later programmatic play() calls.
    audio.play().then(() => audio.pause()).catch(() => {});
    setJoined(true);
  }

  useEffect(() => {
    if (!joined) return;
    let cancelled = false;

    const base =
      WS_BASE || (location.protocol === "https:" ? "wss://" : "ws://") + location.host;
    const ws = new WebSocket(`${base}/ws/${code}`);
    wsRef.current = ws;

    function pingOnce() {
      ws.send(JSON.stringify({ type: "ping", clientSendTime: Date.now() }));
    }

    function syncClock(rounds = 8) {
      let done = 0;
      const onMsg = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type !== "pong") return;
        const clientRecvTime = Date.now();
        const rtt = clientRecvTime - msg.clientSendTime;
        const offset = msg.serverTime - (msg.clientSendTime + rtt / 2);
        if (rtt < bestRttRef.current) {
          bestRttRef.current = rtt;
          clockOffsetRef.current = offset;
        }
        done++;
        if (done < rounds) setTimeout(pingOnce, 150);
      };
      ws.addEventListener("message", onMsg);
      pingOnce();
    }

    async function loadSongs() {
      const res = await fetch(`${API_BASE}/api/songs`);
      const list = await res.json();
      setSongs(list);
      if (list.length) setSelectedSong((s) => s || list[0]);
    }

    function loadSong(name, cb) {
      currentSongRef.current = name;
      const audio = audioRef.current;
      audio.src = `${API_BASE}/music/${encodeURIComponent(name)}`;
      audio.load();
      if (cb) audio.oncanplaythrough = cb;
    }

    function schedulePlay(msg) {
      if (scheduledTimerRef.current) clearTimeout(scheduledTimerRef.current);
      const audio = audioRef.current;
      audio.currentTime = msg.position || 0;
      // Convert the server's target moment to this phone's own clock, using
      // the offset measured above -- this is what keeps every phone's
      // speaker starting at (close to) the same instant.
      const targetClientTime = msg.startAt - clockOffsetRef.current;
      const delay = targetClientTime - Date.now();
      if (delay <= 0) audio.play().catch(() => {});
      else scheduledTimerRef.current = setTimeout(() => audio.play().catch(() => {}), delay);
    }

    ws.onopen = () => {
      if (cancelled) return;
      setStatus("connected — authenticating…");
      const savedPassword = sessionStorage.getItem(`ble_sync:${code}:password`) || "";
      ws.send(JSON.stringify({ type: "auth", password: savedPassword }));
      syncClock();
      loadSongs();
    };

    ws.onclose = (ev) => {
      if (cancelled) return;
      setStatus(ev.code === 4404 ? "room not found" : "disconnected");
      if (ev.code === 4404) setError("That room code doesn't exist (maybe the server restarted).");
    };

    ws.onerror = () => { if (!cancelled) setStatus("connection error"); };

    ws.onmessage = (ev) => {
      if (cancelled) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }

      if (msg.type === "auth") {
        setIsController(msg.controller);
        setStatus(msg.controller ? "connected — you are the controller" : "connected — listening");
        return;
      }

      if (msg.type === "state") {
        if (msg.song && msg.song !== currentSongRef.current) loadSong(msg.song);
        if (msg.song) {
          setSelectedSong(msg.song);
          setNowPlaying("Now playing: " + msg.song);
        }
        if (!msg.playing) {
          audioRef.current.pause();
          audioRef.current.currentTime = msg.position || 0;
        }
        return;
      }

      if (msg.type === "play") {
        if (msg.song !== currentSongRef.current) loadSong(msg.song, () => schedulePlay(msg));
        else schedulePlay(msg);
        setNowPlaying("Now playing: " + msg.song);
        return;
      }

      if (msg.type === "pause") {
        if (scheduledTimerRef.current) clearTimeout(scheduledTimerRef.current);
        audioRef.current.pause();
        audioRef.current.currentTime = msg.position || 0;
      }
    };

    return () => {
      cancelled = true;
      ws.close();
    };
  }, [joined, code]);

  function send(msg) {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }

  function handlePlay() {
    if (!selectedSong) return;
    send({ type: "host:selectSong", song: selectedSong });
    send({ type: "host:play", position: audioRef.current.currentTime || 0 });
  }

  function handlePause() {
    send({ type: "host:pause" });
  }

  return (
    <div>
      <h1>🔊 ble_sync</h1>
      <div className="card">
        <div className="room-code">{code}</div>
        <p className="small" style={{ marginTop: 0 }}>Share this code with everyone joining.</p>

        {!joined ? (
          <button onClick={unlockAndJoin}>Join Party</button>
        ) : (
          <>
            <div className="status">{status}</div>

            <div className="section">
              <h2>Song</h2>
              <select
                value={selectedSong}
                onChange={(e) => setSelectedSong(e.target.value)}
                disabled={!isController || songs.length === 0}
              >
                {songs.length === 0 && <option>No songs on the server yet</option>}
                {songs.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            {isController ? (
              <div className="section controls">
                <button onClick={handlePlay}>▶ Play</button>
                <button className="secondary" onClick={handlePause}>⏸ Pause</button>
              </div>
            ) : (
              <p className="small">You're listening — ask the controller to hit play.</p>
            )}

            {nowPlaying && <div className="small">{nowPlaying}</div>}
          </>
        )}

        {error && <div className="error">{error}</div>}
      </div>

      <audio ref={audioRef} preload="auto" />
      <button className="link" onClick={onLeave}>Leave room</button>
    </div>
  );
}
