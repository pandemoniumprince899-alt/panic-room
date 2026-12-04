// ─── Login / Register page ────────────────────────────────────────────────────
// Uses React Router's server-side loader + action to interact with MongoDB.
// The loader redirects already-logged-in users to "/".
// The action handles email/password registration and login; Google uses a
// separate server-side OAuth flow. Successful sign-in sets the session cookie.
//
// A decorative zombie SVG is rendered on the right side of the page (pure CSS/SVG,
// no image files used). It animates with a slow shamble and glowing red eyes.
import {
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
} from "react-router";
import { useEffect, useState } from "react";
import type { Route } from "./+types/login";
import { getUserSession, createUserSession } from "../lib/session.server.js";
import { registerUser, loginUser } from "../lib/auth.server.js";
import { getGoogleOAuthConfig } from "../lib/google-oauth.server.js";

// ── Page meta ────────────────────────────────────────────────────────────────
export function meta({}: Route.MetaArgs) {
  return [
    { title: "LAST LIGHT — Identify Yourself" },
    { name: "description", content: "Sign in or register to track your survival progress." },
  ];
}

// ── Loader: redirect if already authenticated ────────────────────────────────
export async function loader({ request }: Route.LoaderArgs) {
  const session = await getUserSession(request);
  if (session) {
    throw redirect("/");
  }

  const errorCode = new URL(request.url).searchParams.get("error");
  const googleError = {
    google_setup: "Google sign-in needs server configuration before it can be used.",
    google_denied: "Google sign-in was cancelled.",
    google_invalid: "The Google sign-in request expired. Please try again.",
    google_failed: "Google could not verify your account. Please try again.",
    google_account: "Could not create your Google account. If this email already has an account, sign in with email and password.",
  }[errorCode ?? ""] ?? null;

  return {
    googleEnabled: getGoogleOAuthConfig() !== null,
    googleError,
  };
}

// ── Action: handle register + login ──────────────────────────────────────────
export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();

  const intent   = String(formData.get("intent")   ?? "login");
  const username = String(formData.get("username")  ?? "").trim();
  const email     = String(formData.get("email")     ?? "").trim().toLowerCase();
  const identifier = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password")  ?? "").trim();

  // ── Register ─────────────────────────────────────────────────────────────
  if (intent === "register") {
    if (!username || !email || !password) {
      return { error: "Name, email, and password are all required.", intent };
    }
    if (username.length < 2 || username.length > 24) {
      return { error: "Name must be 2–24 characters.", intent };
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: "Enter a valid email address.", intent };
    }
    if (password.length < 4) {
      return { error: "Password too short. At least 4 characters.", intent };
    }

    const result = await registerUser(username, email, password);
    if (!result.ok) return { error: result.error, intent };

    const cookie = await createUserSession(request, result.userId, result.username);
    throw redirect("/", {
      headers: { "Set-Cookie": cookie },
    });
  }

  // ── Login ─────────────────────────────────────────────────────────────────
  if (!identifier || !password) {
    return { error: "Enter your email or survivor name and password.", intent };
  }
  if (password.length < 4) {
    return { error: "Password too short. At least 4 characters.", intent };
  }

  const result = await loginUser(identifier, password);
  if (!result.ok) return { error: result.error, intent };

  const cookie = await createUserSession(request, result.userId, result.username);
  throw redirect("/", {
    headers: { "Set-Cookie": cookie },
  });
}

// ── Zombie SVG (pure SVG, no image files) ────────────────────────────────────
// Hand-drawn zombie silhouette: ragged clothes, exposed ribs, outstretched arms,
// tattered jaw, glowing red eyes. Rendered entirely in SVG paths and shapes.
function ZombieSvg() {
  return (
    <svg
      className="login-zombie"
      viewBox="0 0 220 420"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* ── Head ─────────────────────────────────────────────────────── */}
      {/* Skull shape — slightly lopsided */}
      <path
        d="M82 55 C78 20 110 8 138 15 C165 22 172 50 165 75 C160 92 145 102 130 105 L128 118 L102 118 L100 105 C85 100 70 83 82 55Z"
        fill="#1a0f0f"
        stroke="#3a1515"
        strokeWidth="1.2"
      />
      {/* Jaw — detached / hanging */}
      <path
        d="M100 118 C95 125 92 135 96 140 C100 145 118 148 128 145 C135 142 133 130 128 118Z"
        fill="#1a0f0f"
        stroke="#3a1515"
        strokeWidth="1"
      />
      {/* Ragged jaw gap / torn flesh */}
      <path
        d="M104 128 L108 137 M112 127 L113 138 M118 128 L117 138 M122 128 L123 137"
        stroke="#5a2020"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Teeth exposed */}
      <rect x="104" y="135" width="5"  height="7" rx="1" fill="#c8b8a0" opacity="0.7"/>
      <rect x="111" y="134" width="5"  height="8" rx="1" fill="#c8b8a0" opacity="0.7"/>
      <rect x="118" y="134" width="4"  height="7" rx="1" fill="#c8b8a0" opacity="0.65"/>
      <rect x="124" y="136" width="4"  height="6" rx="1" fill="#c8b8a0" opacity="0.6"/>

      {/* ── Eyes (glowing red) ────────────────────────────────────────── */}
      <ellipse cx="102" cy="68" rx="10" ry="10" fill="#0d0505"/>
      <ellipse cx="102" cy="68" rx="6"  ry="6"  fill="#c0180a" opacity="0.9"/>
      <ellipse cx="102" cy="68" rx="3"  ry="3"  fill="#ff3a1a"/>
      <ellipse cx="102" cy="66" rx="1.5" ry="1" fill="rgba(255,220,200,0.5)"/>
      {/* Eye glow filter */}
      <ellipse cx="102" cy="68" rx="8"  ry="8"  fill="none" stroke="#c0180a" strokeWidth="2" opacity="0.3"/>

      <ellipse cx="135" cy="68" rx="10" ry="10" fill="#0d0505"/>
      <ellipse cx="135" cy="68" rx="6"  ry="6"  fill="#c0180a" opacity="0.9"/>
      <ellipse cx="135" cy="68" rx="3"  ry="3"  fill="#ff3a1a"/>
      <ellipse cx="135" cy="66" rx="1.5" ry="1" fill="rgba(255,220,200,0.5)"/>
      <ellipse cx="135" cy="68" rx="8"  ry="8"  fill="none" stroke="#c0180a" strokeWidth="2" opacity="0.3"/>

      {/* Nose cavity — just two dark holes */}
      <ellipse cx="116" cy="85" rx="3.5" ry="4" fill="#0a0505"/>
      <ellipse cx="124" cy="85" rx="3"   ry="4" fill="#0a0505"/>

      {/* Cheekbone cracks */}
      <path d="M90 70 L95 78 M88 80 L93 83" stroke="#2a0a0a" strokeWidth="1" opacity="0.7"/>
      <path d="M148 72 L143 79 M150 82 L145 85" stroke="#2a0a0a" strokeWidth="1" opacity="0.7"/>

      {/* ── Neck ──────────────────────────────────────────────────────── */}
      <path
        d="M108 118 L106 148 L124 148 L122 118Z"
        fill="#1a0f0f"
        stroke="#2a1010"
        strokeWidth="1"
      />
      {/* Neck wound */}
      <path d="M107 132 C110 128 120 128 123 132" stroke="#8a1a1a" strokeWidth="2" fill="none"/>

      {/* ── Torso ─────────────────────────────────────────────────────── */}
      {/* Ragged shirt / torso */}
      <path
        d="M75 148 C68 155 62 170 65 195 L68 240 L80 245 L82 290 L148 290 L150 245 L162 240 L165 195 C168 170 162 155 155 148 L124 148 L118 160 L112 148Z"
        fill="#1a0d0d"
        stroke="#2a1010"
        strokeWidth="1.2"
      />
      {/* Shirt tears / tatter marks */}
      <path d="M80 165 L76 180 M88 155 L85 170 M150 165 L154 178 M142 155 L146 168"
        stroke="#2a0a0a" strokeWidth="1.5" strokeLinecap="round"/>
      {/* Exposed ribs — the defining zombie look */}
      <path d="M94 190 C88 195 86 205 94 207 C102 209 105 198 100 192Z" fill="#0a0505" stroke="#3a1515" strokeWidth="1"/>
      <path d="M98 207 C92 213 91 222 99 224 C107 226 109 215 104 209Z" fill="#0a0505" stroke="#3a1515" strokeWidth="1"/>
      <path d="M101 224 C96 230 96 238 103 239 C110 240 112 231 108 225Z" fill="#0a0505" stroke="#3a1515" strokeWidth="1"/>
      <path d="M124 190 C130 195 132 205 124 207 C116 209 113 198 118 192Z" fill="#0a0505" stroke="#3a1515" strokeWidth="1"/>
      <path d="M120 207 C126 213 127 222 119 224 C111 226 109 215 114 209Z" fill="#0a0505" stroke="#3a1515" strokeWidth="1"/>
      <path d="M117 224 C122 230 122 238 115 239 C108 240 106 231 110 225Z" fill="#0a0505" stroke="#3a1515" strokeWidth="1"/>
      {/* Sternum line */}
      <line x1="110" y1="155" x2="110" y2="285" stroke="#2a0808" strokeWidth="1.5" opacity="0.5"/>

      {/* ── Left arm — outstretched reaching forward ───────────────────── */}
      <path
        d="M75 155 C62 158 42 162 18 160 C8 159 2 165 4 172 C6 178 20 182 35 180 C52 177 68 175 78 172Z"
        fill="#1a0d0d"
        stroke="#2a1010"
        strokeWidth="1.2"
      />
      {/* Torn sleeve */}
      <path d="M50 162 L46 173 M38 161 L34 174" stroke="#2a0808" strokeWidth="1.2" strokeLinecap="round"/>
      {/* Bony left hand reaching */}
      <path d="M4 172 C0 168 -4 170 -3 176 C-2 182 4 185 8 180Z" fill="#1a0d0d" stroke="#3a1515" strokeWidth="1"/>
      {/* Fingers */}
      <path d="M4 172 L-6 165 M3 174 L-5 172 M4 176 L-5 178 M5 178 L-3 184" stroke="#2a1010" strokeWidth="1.3" strokeLinecap="round"/>

      {/* ── Right arm — raised at a different angle ───────────────────── */}
      <path
        d="M155 155 C168 150 192 145 210 148 C220 150 224 158 220 164 C216 170 200 171 185 169 C170 167 158 168 148 165Z"
        fill="#1a0d0d"
        stroke="#2a1010"
        strokeWidth="1.2"
      />
      {/* Torn sleeve right */}
      <path d="M172 150 L176 162 M184 148 L187 160" stroke="#2a0808" strokeWidth="1.2" strokeLinecap="round"/>
      {/* Right hand */}
      <path d="M220 164 C226 162 228 168 224 173 C220 177 215 174 216 168Z" fill="#1a0d0d" stroke="#3a1515" strokeWidth="1"/>
      <path d="M220 164 L228 158 M221 166 L229 164 M220 169 L228 170 M218 171 L225 176" stroke="#2a1010" strokeWidth="1.3" strokeLinecap="round"/>

      {/* ── Legs ──────────────────────────────────────────────────────── */}
      {/* Left leg */}
      <path
        d="M82 290 L75 360 L80 365 L92 365 L98 310 L105 290Z"
        fill="#1a0d0d"
        stroke="#2a1010"
        strokeWidth="1.2"
      />
      {/* Right leg — slightly bent outward, zombie gait */}
      <path
        d="M118 290 L122 310 L128 365 L140 365 L145 358 L138 290Z"
        fill="#1a0d0d"
        stroke="#2a1010"
        strokeWidth="1.2"
      />
      {/* Trouser tears */}
      <path d="M80 310 L77 325 M82 330 L79 342" stroke="#2a0808" strokeWidth="1.2" strokeLinecap="round"/>
      <path d="M138 315 L141 328 M136 338 L139 350" stroke="#2a0808" strokeWidth="1.2" strokeLinecap="round"/>
      {/* Left foot */}
      <path d="M75 360 C68 362 65 370 70 374 C75 378 88 374 92 365Z" fill="#1a0d0d" stroke="#2a1010" strokeWidth="1"/>
      {/* Right foot */}
      <path d="M145 358 C152 362 155 370 150 373 C145 376 132 372 128 365Z" fill="#1a0d0d" stroke="#2a1010" strokeWidth="1"/>

      {/* ── Blood drips ───────────────────────────────────────────────── */}
      <path d="M110 142 C110 146 109 150 110 154" stroke="#8a1515" strokeWidth="2" strokeLinecap="round"/>
      <path d="M94 207 C93 212 92 217 93 220"    stroke="#6a1010" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M124 207 C125 212 126 216 125 219" stroke="#6a1010" strokeWidth="1.5" strokeLinecap="round"/>

      {/* ── Eye glow halos (animated in CSS) ─────────────────────────── */}
      <ellipse className="zombie-eye-glow" cx="102" cy="68" rx="10" ry="10" fill="#c0180a" opacity="0.15"/>
      <ellipse className="zombie-eye-glow" cx="135" cy="68" rx="10" ry="10" fill="#c0180a" opacity="0.15"/>
    </svg>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Login() {
  // actionData is returned from the action when validation fails.
  const actionData = useActionData<typeof action>();
  const { googleEnabled, googleError } = useLoaderData<typeof loader>();
  // navigation.state is "submitting" while the form POST is in-flight.
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const [selectedTab, setSelectedTab] = useState<"login" | "register">("login");

  useEffect(() => {
    if (actionData) {
      setSelectedTab(actionData.intent === "register" ? "register" : "login");
    }
  }, [actionData]);

  const activeTab = selectedTab;

  return (
    <main className="auth-shell">
      {/* Atmospheric grain overlay */}
      <div className="grain-overlay" aria-hidden="true" />

      {/* Zombie silhouette on the right */}
      <ZombieSvg />

      <div className="auth-card">
        {/* ── Card header ──────────────────────────────────────────────── */}
        <div className="auth-card__header">
          <div className="auth-lock-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <rect x="5" y="11" width="14" height="10" rx="1" strokeWidth="1.4" stroke="currentColor"/>
              <path d="M8 11V7a4 4 0 0 1 8 0v4" strokeWidth="1.4" stroke="currentColor" fill="none"/>
              <circle cx="12" cy="16" r="1.5" fill="currentColor"/>
            </svg>
          </div>
          <h1 className="auth-title">IDENTITY CHECK</h1>
          <p className="auth-subtitle">
            Prove you survived. Access your record.
          </p>
        </div>

        {/* ── Mode tabs ────────────────────────────────────────────────── */}
        {/* Tabs only switch modes; the form submits the selected intent. */}
        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            onClick={() => setSelectedTab("login")}
            role="tab"
            aria-selected={activeTab === "login"}
            className={`auth-tab ${activeTab === "login" ? "auth-tab--active" : ""}`}
          >
            SIGN IN
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab("register")}
            role="tab"
            aria-selected={activeTab === "register"}
            className={`auth-tab ${activeTab === "register" ? "auth-tab--active" : ""}`}
          >
            REGISTER
          </button>
        </div>

        {/* ── Auth form ────────────────────────────────────────────────── */}
        {/* React Router's <Form> component sends a POST to this route's action. */}
        <Form id="auth-form" method="post" className="auth-form">
          {activeTab === "register" ? (
            <>
              <div className="auth-field">
                <label htmlFor="auth-username" className="auth-label">SURVIVOR NAME</label>
                <input
                  id="auth-username"
                  name="username"
                  type="text"
                  className="auth-input"
                  autoComplete="username"
                  maxLength={24}
                  placeholder="Choose a name"
                  aria-required="true"
                />
              </div>
              <div className="auth-field">
                <label htmlFor="auth-email" className="auth-label">EMAIL ADDRESS</label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  className="auth-input"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="you@example.com"
                  aria-required="true"
                />
              </div>
            </>
          ) : (
            <div className="auth-field">
              <label htmlFor="auth-identifier" className="auth-label">EMAIL OR SURVIVOR NAME</label>
              <input
                id="auth-identifier"
                name="identifier"
                type="text"
                className="auth-input"
                autoComplete="username"
                placeholder="Email or survivor name"
                aria-required="true"
              />
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="auth-password" className="auth-label">ACCESS CODE</label>
            <input
              id="auth-password"
              name="password"
              type="password"
              className="auth-input"
              autoComplete={activeTab === "register" ? "new-password" : "current-password"}
              placeholder="Min. 4 characters"
              aria-required="true"
            />
          </div>

          {/* Error returned from the action */}
          {actionData && actionData.intent === activeTab && actionData.error && (
            <p className="auth-error" role="alert">{actionData.error}</p>
          )}

          {/* Submit the selected sign-in or registration intent. */}
          <button
            type="submit"
            name="intent"
            value={activeTab}
            className="auth-submit"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "ACCESSING..."
              : activeTab === "login"
                ? "BREACH ENTRY"
                : "REGISTER SURVIVOR"}
          </button>
        </Form>

        <div className="auth-provider-divider"><span>OR USE GOOGLE</span></div>
        {googleEnabled ? (
          <Link to="/auth/google" className="auth-google-button">
            <span className="auth-google-mark" aria-hidden="true">G</span>
            CONTINUE WITH GOOGLE
          </Link>
        ) : (
          <>
            <button type="button" className="auth-google-button auth-google-button--disabled" disabled>
              <span className="auth-google-mark" aria-hidden="true">G</span>
              GOOGLE SIGN-IN NEEDS SETUP
            </button>
            <p className="auth-provider-note">Add Google OAuth settings on the server to enable this option.</p>
          </>
        )}
        {googleError && <p className="auth-error" role="alert">{googleError}</p>}

        <p className="auth-footer-note">
          {activeTab === "login"
            ? "No account yet? Click REGISTER above."
            : "Already have an account? Click SIGN IN above."}
        </p>
      </div>
    </main>
  );
}
