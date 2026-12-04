// ─── Route manifest ─────────────────────────────────────────────────────────
// React Router v7 framework-mode route config.
import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),                       // /
  route("login",       "routes/login.tsx"),        // /login
  route("auth/google", "routes/auth.google.tsx"),  // /auth/google
  route("auth/google/callback", "routes/auth.google.callback.tsx"),
  route("stats",       "routes/stats.tsx"),        // /stats
  route("leaderboard", "routes/leaderboard.tsx"),  // /leaderboard
  route("logout",      "routes/logout.tsx"),       // /logout  (action-only)
  route("api/session", "routes/api.session.tsx"),  // /api/session  (POST to log a session)
] satisfies RouteConfig;
