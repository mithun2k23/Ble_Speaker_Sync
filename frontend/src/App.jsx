import React, { useEffect, useState } from "react";
import Home from "./pages/Home.jsx";
import Room from "./pages/Room.jsx";

export default function App() {
  const [roomCode, setRoomCode] = useState(
    () => new URLSearchParams(location.search).get("room") || ""
  );

  // Keep the URL shareable: ?room=CODE so a direct link drops people straight in.
  useEffect(() => {
    const url = new URL(location.href);
    if (roomCode) url.searchParams.set("room", roomCode);
    else url.searchParams.delete("room");
    history.replaceState(null, "", url);
  }, [roomCode]);

  if (!roomCode) {
    return <Home onJoin={setRoomCode} />;
  }
  return <Room code={roomCode} onLeave={() => setRoomCode("")} />;
}
