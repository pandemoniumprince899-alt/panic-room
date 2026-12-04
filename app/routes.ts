// ─── Route manifest ─────────────────────────────────────────────────────────
// React Router v7 framework-mode route config.
// Each entry maps a URL path to a route module file inside app/routes/.
import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  // Home — the main timer (/)
  index("routes/home.tsx"),
  // Login / sign-up page (/login)
  route("login", "routes/login.tsx"),
  // Progress / stats dashboard (/stats)
  route("stats", "routes/stats.tsx"),
] satisfies RouteConfig;
