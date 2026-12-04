// ─── Root layout ─────────────────────────────────────────────────────────────
// The persistent HTML shell that wraps every page.
// A root loader reads the signed session cookie server-side so the nav bar
// is rendered correctly on the first request (no flash of wrong state).
// The logout button POSTs to /logout which destroys the cookie.
import {
  isRouteErrorResponse,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  Form,
} from "react-router";

import type { Route } from "./+types/root";
import { getUserSession } from "./lib/session.server.js";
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

// ── Root loader: read the session cookie ──────────────────────────────────
// Runs on every navigation. Returns the username (or null) so the nav bar
// always reflects the real auth state from the cookie.
export async function loader({ request }: Route.LoaderArgs) {
  const session = await getUserSession(request);
  return { username: session?.username ?? null };
}

// ── Persistent HTML shell ───────────────────────────────────────────────────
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

// ── Shared app shell with nav bar ─────────────────────────────────────────
export default function App() {
  const { username } = useLoaderData<typeof loader>();

  return (
    <>
      {/* ── Global navigation bar ── */}
      <nav className="global-nav" aria-label="Site navigation">
        {/* Brand */}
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
          {username && (
            <NavLink to="/stats" className={({ isActive }) => isActive ? "nav-link nav-link--active" : "nav-link"}>
              PROGRESS
            </NavLink>
          )}
          <NavLink to="/leaderboard" className={({ isActive }) => isActive ? "nav-link nav-link--active" : "nav-link"}>
            RANKINGS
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
              {/* POST to /logout to destroy the cookie */}
              <Form method="post" action="/logout" style={{ display: "contents" }}>
                <button type="submit" className="nav-logout-btn">RETREAT</button>
              </Form>
            </>
          ) : (
            <NavLink to="/login" className="nav-login-btn">IDENTIFY</NavLink>
          )}
        </div>
      </nav>

      {/* Active route renders here */}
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
