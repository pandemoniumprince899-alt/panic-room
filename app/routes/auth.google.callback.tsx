import { redirect } from "react-router";
import type { Route } from "./+types/auth.google.callback";
import {
  createGoogleOAuthClient,
  getGoogleOAuthConfig,
} from "../lib/google-oauth.server.js";
import { loginWithGoogle } from "../lib/auth.server.js";
import {
  consumeGoogleOAuthSession,
  createUserSession,
  getUserSession,
} from "../lib/session.server.js";

function loginRedirect(error: string, cookie?: string): never {
  throw redirect(`/login?error=${error}`, {
    headers: cookie ? { "Set-Cookie": cookie } : undefined,
  });
}

export async function loader({ request }: Route.LoaderArgs) {
  if (await getUserSession(request)) throw redirect("/");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!state) loginRedirect("google_invalid");

  const oauthSession = await consumeGoogleOAuthSession(request, state);
  if (!oauthSession) loginRedirect("google_invalid");
  if (url.searchParams.has("error")) {
    loginRedirect("google_denied", oauthSession.cookie);
  }
  if (!code) loginRedirect("google_invalid", oauthSession.cookie);

  const config = getGoogleOAuthConfig();
  if (!config) loginRedirect("google_setup", oauthSession.cookie);

  const client = createGoogleOAuthClient(config);
  let googleProfile: { googleId: string; email: string; displayName?: string };
  try {
    const { tokens } = await client.getToken({
      code,
      codeVerifier: oauthSession.codeVerifier,
    });
    if (!tokens.id_token) throw new Error("Google did not return an ID token.");

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: config.clientId,
    });
    const payload = ticket.getPayload();
    if (
      !payload?.sub ||
      !payload.email ||
      payload.email_verified !== true ||
      payload.nonce !== oauthSession.nonce
    ) {
      throw new Error("Google identity token failed verification.");
    }

    googleProfile = {
      googleId: payload.sub,
      email: payload.email,
      displayName: payload.name,
    };
  } catch (error) {
    console.error(
      "Google sign-in verification failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
    loginRedirect("google_failed", oauthSession.cookie);
  }

  const result = await loginWithGoogle(
    googleProfile.googleId,
    googleProfile.email,
    googleProfile.displayName,
  );
  if (!result.ok) loginRedirect("google_account", oauthSession.cookie);

  const cookie = await createUserSession(
    request,
    result.userId,
    result.username,
  );
  throw redirect("/", {
    headers: { "Set-Cookie": cookie },
  });
}

export default function GoogleCallback() {
  return null;
}
