import React, { useState } from "react";
import { API_BASE } from "../lib/api.js";

export default function Home({ onJoin }) {
  const [createPassword, setCreatePassword] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createRoom() {
    setError("");
    if (createPassword.trim().length < 3) {
      setError("Pick a controller password at least 3 characters long.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: createPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not create room.");
      sessionStorage.setItem(`ble_sync:${data.code}:password`, createPassword);
      onJoin(data.code);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function joinExisting() {
    setError("");
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setError("Enter a room code.");
      return;
    }
    if (joinPassword.trim()) {
      sessionStorage.setItem(`ble_sync:${code}:password`, joinPassword.trim());
    }
    onJoin(code);
  }

  return (
    <div>
      <h1>🔊 ble_sync</h1>
      <p className="sub">Synced music, everyone's own Bluetooth speaker.</p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Start a new party</h2>
        <input
          type="password"
          placeholder="Set a controller password"
          value={createPassword}
          onChange={(e) => setCreatePassword(e.target.value)}
        />
        <button disabled={busy} onClick={createRoom}>
          {busy ? "Creating…" : "Create Room"}
        </button>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Join a party</h2>
        <input
          placeholder="Room code (e.g. AB2CX)"
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
        />
        <input
          type="password"
          placeholder="Password (leave blank to just listen)"
          value={joinPassword}
          onChange={(e) => setJoinPassword(e.target.value)}
        />
        <button className="secondary" onClick={joinExisting}>Join</button>
      </div>

      {error && <div className="error">{error}</div>}
    </div>
  );
}
