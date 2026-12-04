// ─── Cookie session storage ───────────────────────────────────────────────────
// Server-only. Wraps React Router's built-in createCookieSessionStorage to
// give the rest of the app a typed, single-import API for reading and writing
// the signed "last-light" session cookie.
//
// The cookie is HttpOnly (never readable by JS), Secure in production,
// SameSite=Lax, and signed with SESSION_SECRET so it can't be forged.

import { createCookieSessionStorage } from "react-router";
import type { SessionStorage } from "react-router";

let storage: SessionStorage | undefined;

function getStorage(): SessionStorage {
  if (storage) return storage;

  const secret =
    process.env["SESSION_SECRET"] ??
    (process.env["NODE_ENV"] === "production"
      ? undefined
      : "dev-secret-change-me");
  if (!secret) {
    throw new Error("SESSION_SECRET must be set in production.");
  }

  storage = createCookieSessionStorage({
    cookie: {
      name: "ll_session",
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
      sameSite: "lax",
      secrets: [secret],
      secure: process.env["NODE_ENV"] === "production",
    },
  });
  return storage;
}

// ── Session data shape ───────────────────────────────────────────────────────
// Everything stored inside the signed cookie.
export type SessionData = {
  userId: string;
  username: string;
};

export type GoogleOAuthSession = {
  codeVerifier: string;
  nonce: string;
  cookie: string;
};

/**
 * Reads the session from the request's Cookie header.
 * Returns the typed session data, or null if not logged in.
 */
export async function getUserSession(
  request: Request,
): Promise<SessionData | null> {
  const session = await getStorage().getSession(request.headers.get("Cookie"));
  const userId   = session.get("userId")   as string | undefined;
  const username = session.get("username") as string | undefined;
  if (!userId || !username) return null;
  return { userId, username };
}

/**
 * Builds the Set-Cookie header value for a successful login/register.
 * Pass the returned string to the response `headers` object.
 */
export async function createUserSession(
  request: Request,
  userId: string,
  username: string,
): Promise<string> {
  const session = await getStorage().getSession(request.headers.get("Cookie"));
  session.unset("googleOAuthState");
  session.unset("googleOAuthNonce");
  session.unset("googleCodeVerifier");
  session.set("userId", userId);
  session.set("username", username);
  return getStorage().commitSession(session);
}

export async function createGoogleOAuthSession(
  request: Request,
  state: string,
  nonce: string,
  codeVerifier: string,
): Promise<string> {
  const session = await getStorage().getSession(request.headers.get("Cookie"));
  session.set("googleOAuthState", state);
  session.set("googleOAuthNonce", nonce);
  session.set("googleCodeVerifier", codeVerifier);
  return getStorage().commitSession(session);
}

export async function consumeGoogleOAuthSession(
  request: Request,
  state: string,
): Promise<GoogleOAuthSession | null> {
  const session = await getStorage().getSession(request.headers.get("Cookie"));
  const savedState = session.get("googleOAuthState");
  const nonce = session.get("googleOAuthNonce");
  const codeVerifier = session.get("googleCodeVerifier");
  if (
    typeof savedState !== "string" ||
    savedState !== state ||
    typeof nonce !== "string" ||
    typeof codeVerifier !== "string"
  ) {
    return null;
  }

  session.unset("googleOAuthState");
  session.unset("googleOAuthNonce");
  session.unset("googleCodeVerifier");
  const cookie = await getStorage().commitSession(session);
  return { codeVerifier, nonce, cookie };
}

/**
 * Builds the Set-Cookie header value that clears the session cookie (logout).
 */
export async function clearUserSession(request: Request): Promise<string> {
  const session = await getStorage().getSession(request.headers.get("Cookie"));
  return getStorage().destroySession(session);
}
