import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, /api, /music and /ws are proxied to the FastAPI backend so the
// app is same-origin (no CORS, phone-friendly).
export default defineConfig({
  // "/" locally and in the Docker single-image deploy; "/<repo>/" on GitHub Pages
  // (set by .github/workflows/deploy-pages.yml).
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": { target: process.env.VITE_PROXY_TARGET ?? "http://localhost:8000", changeOrigin: true },
      "/music": { target: process.env.VITE_PROXY_TARGET ?? "http://localhost:8000", changeOrigin: true },
      "/ws": { target: process.env.VITE_PROXY_WS_TARGET ?? "ws://localhost:8000", ws: true },
    },
  },
});
