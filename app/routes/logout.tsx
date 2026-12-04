// ─── Logout action ────────────────────────────────────────────────────────────
// This is an action-only route — it has no component (no UI).
// POSTing to /logout destroys the session cookie and redirects to /login.
import { redirect } from "react-router";
import type { Route } from "./+types/logout";
import { clearUserSession } from "../lib/session.server.js";

export async function action({ request }: Route.ActionArgs) {
  const cookie = await clearUserSession(request);
  throw redirect("/login", {
    headers: { "Set-Cookie": cookie },
  });
}

// No GET handler — redirect anyone who lands here by accident.
export async function loader() {
  throw redirect("/");
}

// No default export (action-only route).
export default function Logout() {
  return null;
}
