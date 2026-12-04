// ─── Root layout ─────────────────────────────────────────────────────────────
// This file is the persistent HTML shell that wraps every page.
// It also exports a shared nav bar that reads the logged-in user from
// localStorage and shows their name + links to all three pages.
import {
  isRouteErrorResponse,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
  useNavigate,
} from "react-router";
import { useEffect, useState } from "react";

import type { Route } from "./+types/root";
import "./app.css";

// ── Font link tags ─────────────────────────────────────────────────────────
export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

// ── Persistent HTML shell ───────────────────────────────────────────────────
// React Router calls this once to build the full <html> document.
// `children` is whatever the active route renders.
export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

// ── Storage key shared with all pages ────────────────────────────────────
const SESSION_KEY = "last-light-session";

// ── Shared app shell with nav bar ─────────────────────────────────────────
// App wraps every route with a minimal horror-themed nav bar.
// The nav reads localStorage on mount so it always reflects the current
// login state without requiring a server round-trip.
export default function App() {
  const navigate = useNavigate();
  const [username, setUsername] = useState<string | null>(null);

  // Read session from localStorage when the component first mounts
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (raw) {
        const session = JSON.parse(raw) as { username?: string };
        if (session?.username) setUsername(session.username);
      }
    } catch {
      // localStorage unavailable — stay logged-out
    }

    // Listen for storage events so the nav updates when login/logout happens
    // in the same tab (via manual dispatchEvent) or another tab.
    const handler = (e: StorageEvent | Event) => {
      const key = (e as StorageEvent).key;
      if (key && key !== SESSION_KEY) return; // ignore unrelated keys
      try {
        const raw = window.localStorage.getItem(SESSION_KEY);
        if (raw) {
          const session = JSON.parse(raw) as { username?: string };
          setUsername(session?.username ?? null);
        } else {
          setUsername(null);
        }
      } catch {
        setUsername(null);
      }
    };
    window.addEventListener("storage", handler);
    window.addEventListener("last-light-auth", handler);
    return () => {
      window.removeEventListener("storage", handler);
      window.removeEventListener("last-light-auth", handler);
    };
  }, []);

  function handleLogout() {
    window.localStorage.removeItem(SESSION_KEY);
    setUsername(null);
    // Notify other components in the same tab
    window.dispatchEvent(new Event("last-light-auth"));
    navigate("/login");
  }

  return (
    <>
      {/* ── Global navigation bar ── */}
      <nav className="global-nav" aria-label="Site navigation">
        {/* Brand mark */}
        <NavLink to="/" className="global-nav__brand" aria-label="Timer">
          <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M16 3 28 25H4L16 3Z" />
            <path d="M16 11v7m0 3v.2" />
          </svg>
          <span>LAST<b>LIGHT</b></span>
        </NavLink>

        {/* Page links */}
        <div className="global-nav__links">
          <NavLink to="/" end className={({ isActive }) => isActive ? "nav-link nav-link--active" : "nav-link"}>
            TIMER
          </NavLink>
          <NavLink to="/stats" className={({ isActive }) => isActive ? "nav-link nav-link--active" : "nav-link"}>
            PROGRESS
          </NavLink>
        </div>

        {/* Auth section */}
        <div className="global-nav__auth">
          {username ? (
            <>
              <span className="nav-username">
                <span className="signal-dot" aria-hidden="true" />
                {username.toUpperCase()}
              </span>
              <button type="button" className="nav-logout-btn" onClick={handleLogout}>
                RETREAT
              </button>
            </>
          ) : (
            <NavLink to="/login" className="nav-login-btn">
              IDENTIFY
            </NavLink>
          )}
        </div>
      </nav>

      {/* ── Active route renders here ── */}
      <Outlet />
    </>
  );
}

// ── Error boundary ──────────────────────────────────────────────────────────
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
