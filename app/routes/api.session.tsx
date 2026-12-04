// ─── API: record a completed session ─────────────────────────────────────────
// Called via fetch() from home.tsx whenever a focus round completes.
// Requires authentication (reads the session cookie).
// Body: JSON { focusMinutes: number }
// Returns: 200 OK or 401/400 with an error message.
import { data } from "react-router";
import type { Route } from "./+types/api.session";
import { getUserSession } from "../lib/session.server.js";
import { recordSession } from "../lib/auth.server.js";

export async function action({ request }: Route.ActionArgs) {
  // Only accept POST.
  if (request.method !== "POST") {
    return data({ error: "Method not allowed" }, { status: 405 });
  }

  // Require an authenticated session.
  const session = await getUserSession(request);
  if (!session) {
    return data({ error: "Not authenticated" }, { status: 401 });
  }

  // Parse the JSON body.
  let body: { focusMinutes?: unknown };
  try {
    body = await request.json() as { focusMinutes?: unknown };
  } catch {
    return data({ error: "Invalid JSON body" }, { status: 400 });
  }

  const focusMinutes = Number(body.focusMinutes);

  if (!Number.isFinite(focusMinutes) || focusMinutes < 1) {
    return data({ error: "focusMinutes must be a positive number" }, { status: 400 });
  }

  // Write to MongoDB.
  const date = new Date().toISOString().slice(0, 10);
  await recordSession(session.userId, session.username, focusMinutes, date);

  return data({ ok: true });
}

// No GET handler needed.
export async function loader() {
  return data({ error: "Not found" }, { status: 404 });
}

export default function ApiSession() {
  return null;
}
