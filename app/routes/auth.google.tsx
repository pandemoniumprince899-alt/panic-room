import { randomBytes } from "node:crypto";
import { CodeChallengeMethod } from "google-auth-library";
import { redirect } from "react-router";
import type { Route } from "./+types/auth.google";
import {
  createGoogleOAuthClient,
  getGoogleOAuthConfig,
} from "../lib/google-oauth.server.js";
import {
  createGoogleOAuthSession,
  getUserSession,
} from "../lib/session.server.js";

export async function loader({ request }: Route.LoaderArgs) {
  if (await getUserSession(request)) throw redirect("/");

  const config = getGoogleOAuthConfig();
  if (!config) throw redirect("/login?error=google_setup");

  const client = createGoogleOAuthClient(config);
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  if (!codeChallenge) throw new Error("Could not generate Google OAuth code challenge.");

  const authorizationUrl = client.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
    prompt: "select_account",
  });
  const cookie = await createGoogleOAuthSession(
    request,
    state,
    nonce,
    codeVerifier,
  );

  throw redirect(authorizationUrl, {
    headers: { "Set-Cookie": cookie },
  });
}

export default function GoogleAuth() {
  return null;
}
