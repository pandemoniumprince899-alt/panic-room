// ─── Login / Register page ────────────────────────────────────────────────
// Mock authentication using localStorage. No server required.
// On first visit the user registers a name + password.
// On return visits they sign in with the same credentials.
// The session is stored under "last-light-session" and read by root.tsx
// to display the username in the global nav.
import { useState, useEffect, type FormEvent } from "react";
import { useNavigate } from "react-router";
import type { Route } from "./+types/login";

// ── Page meta ───────────────────────────────────────────────────────────────
export function meta({}: Route.MetaArgs) {
  return [
    { title: "LAST LIGHT — Identify Yourself" },
    { name: "description", content: "Sign in or register to track your survival progress." },
  ];
}

// ── localStorage keys ───────────────────────────────────────────────────────
const SESSION_KEY = "last-light-session";   // current session (read by root nav)
const ACCOUNTS_KEY = "last-light-accounts"; // persisted account list

// ── Types ───────────────────────────────────────────────────────────────────
type Account = {
  username: string;
  passwordHash: string; // simple string comparison — not cryptographic
};

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Load all stored accounts from localStorage. */
function loadAccounts(): Account[] {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as Account[];
  } catch {
    return [];
  }
}

/** Persist the accounts list. */
function saveAccounts(accounts: Account[]) {
  window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

/** Write the active session and notify root.tsx in the same tab. */
function writeSession(username: string) {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ username }));
  window.dispatchEvent(new Event("last-light-auth"));
}

// ── Component ────────────────────────────────────────────────────────────────
export default function Login() {
  const navigate = useNavigate();

  // "login" or "register" tab
  const [mode, setMode] = useState<"login" | "register">("login");

  // Form fields
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Redirect immediately if already logged in
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (raw) {
        const session = JSON.parse(raw) as { username?: string };
        if (session?.username) navigate("/", { replace: true });
      }
    } catch {
      // ignore
    }
  }, [navigate]);

  // ── Form submit handler ───────────────────────────────────────────────────
  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const trimName = username.trim();
    const trimPass = password.trim();

    if (!trimName || !trimPass) {
      setErrorMsg("All fields required. Even the dead leave names.");
      return;
    }
    if (trimName.length < 2 || trimName.length > 24) {
      setErrorMsg("Name must be 2–24 characters.");
      return;
    }
    if (trimPass.length < 4) {
      setErrorMsg("Password too short. At least 4 characters.");
      return;
    }

    const accounts = loadAccounts();

    if (mode === "register") {
      // ── Register ────────────────────────────────────────────────────────
      const taken = accounts.some(
        (a) => a.username.toLowerCase() === trimName.toLowerCase(),
      );
      if (taken) {
        setErrorMsg("That name is already taken. Someone got here first.");
        return;
      }
      const newAccount: Account = { username: trimName, passwordHash: trimPass };
      saveAccounts([...accounts, newAccount]);
      writeSession(trimName);
      navigate("/", { replace: true });
    } else {
      // ── Login ────────────────────────────────────────────────────────────
      const match = accounts.find(
        (a) =>
          a.username.toLowerCase() === trimName.toLowerCase() &&
          a.passwordHash === trimPass,
      );
      if (!match) {
        setErrorMsg("Wrong name or password. Try again, if you dare.");
        return;
      }
      writeSession(match.username);
      navigate("/", { replace: true });
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <main className="auth-shell">
      {/* Atmospheric grain overlay */}
      <div className="grain-overlay" aria-hidden="true" />

      <div className="auth-card">
        {/* Card header */}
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
            {mode === "login"
              ? "Prove you survived. Access your record."
              : "Register your designation. Leave your mark."}
          </p>
        </div>

        {/* Mode tabs */}
        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={`auth-tab ${mode === "login" ? "auth-tab--active" : ""}`}
            onClick={() => { setMode("login"); setErrorMsg(""); }}
          >
            SIGN IN
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={`auth-tab ${mode === "register" ? "auth-tab--active" : ""}`}
            onClick={() => { setMode("register"); setErrorMsg(""); }}
          >
            REGISTER
          </button>
        </div>

        {/* Auth form */}
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {/* Username */}
          <div className="auth-field">
            <label htmlFor="auth-username" className="auth-label">DESIGNATION</label>
            <input
              id="auth-username"
              type="text"
              className="auth-input"
              autoComplete={mode === "login" ? "username" : "off"}
              maxLength={24}
              placeholder="Enter your name"
              value={username}
              onChange={(e) => setUsername(e.currentTarget.value)}
              aria-required="true"
            />
          </div>

          {/* Password */}
          <div className="auth-field">
            <label htmlFor="auth-password" className="auth-label">ACCESS CODE</label>
            <input
              id="auth-password"
              type="password"
              className="auth-input"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="Min. 4 characters"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              aria-required="true"
            />
          </div>

          {/* Error / success messages */}
          {errorMsg && (
            <p className="auth-error" role="alert">{errorMsg}</p>
          )}
          {successMsg && (
            <p className="auth-success" role="status">{successMsg}</p>
          )}

          {/* Submit */}
          <button type="submit" className="auth-submit">
            {mode === "login" ? "BREACH ENTRY" : "REGISTER SURVIVOR"}
          </button>
        </form>

        {/* Footer note */}
        <p className="auth-footer-note">
          {mode === "login"
            ? "No account? Switch to REGISTER above."
            : "Already registered? Switch to SIGN IN above."}
        </p>
      </div>
    </main>
  );
}
