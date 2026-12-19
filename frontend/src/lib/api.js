// Same-origin in dev (Vite proxy) and in the single-image Docker deploy.
// When the frontend is split-deployed (e.g. GitHub Pages) and the backend
// runs elsewhere (e.g. Render), set VITE_API_URL / VITE_WS_URL at build time.
export const API_BASE = import.meta.env.VITE_API_URL || "";
export const WS_BASE =
  import.meta.env.VITE_WS_URL ||
  (API_BASE ? API_BASE.replace(/^http/, "ws") : "");
