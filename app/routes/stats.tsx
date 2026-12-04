// ─── Progress / Stats page ─────────────────────────────────────────────────────
// Server-rendered via a loader that reads MongoDB.
// Shows the logged-in user's full history: KPI cards, 28-day activity grid,
// peak day, recent sessions, and links to the global leaderboard.
// Redirects to /login if the user is not authenticated.
import { redirect, useLoaderData, Link } from "react-router";
import type { Route } from "./+types/stats";
import { getUserSession } from "../lib/session.server.js";
import { connectDB } from "../lib/db.server.js";
import { User, SessionLog } from "../lib/models.server.js";

// ── Page meta ────────────────────────────────────────────────────────────────
export function meta({}: Route.MetaArgs) {
  return [
    { title: "LAST LIGHT — Survival Report" },
    { name: "description", content: "Your full survival record. How long have you held the line?" },
  ];
}

// ── Loader ───────────────────────────────────────────────────────────────────
export async function loader({ request }: Route.LoaderArgs) {
  // Require authentication.
  const session = await getUserSession(request);
  if (!session) throw redirect("/login");

  await connectDB();

  // Fetch the user's aggregate record from the users collection.
  const user = await User.findById(session.userId).lean();
  if (!user) throw redirect("/login");

  // Fetch the last 90 session log entries for this user (sorted newest first).
  const rawLog = await SessionLog.find({ userId: session.userId })
    .sort({ createdAt: -1 })
    .limit(90)
    .lean();

  // Serialize to plain objects (Mongoose docs aren't JSON-safe as-is).
  const sessionLog = rawLog.map((e) => ({
    date: e.date,
    focusMinutes: e.focusMinutes,
  }));

  return {
    username:      user.username,
    totalSessions: user.totalSessions,
    totalMinutes:  user.totalMinutes ?? 0,
    streak:        user.streak ?? 0,
    sessionLog,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatMinutes(total: number) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function dateNDaysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function todayStr(): string { return dateNDaysAgo(0); }

function dayLabel(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return ["SU","MO","TU","WE","TH","FR","SA"][d.getDay()];
}

function shortDate(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return `${d}/${m}`;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Stats() {
  const { username, totalSessions, totalMinutes, streak, sessionLog } =
    useLoaderData<typeof loader>();

  // Build the last 28 days date array (oldest → newest).
  const last28 = Array.from({ length: 28 }, (_, i) => dateNDaysAgo(27 - i));

  // Map date → total focus minutes that day.
  const minutesByDate = new Map<string, number>();
  for (const entry of sessionLog) {
    minutesByDate.set(entry.date, (minutesByDate.get(entry.date) ?? 0) + entry.focusMinutes);
  }

  // Peak day.
  let peakDate = "";
  let peakMinutes = 0;
  for (const [date, mins] of minutesByDate) {
    if (mins > peakMinutes) { peakDate = date; peakMinutes = mins; }
  }

  // Most recent 10 sessions.
  const recentSessions = [...sessionLog].slice(0, 10);

  // Activity grid intensity.
  function cellIntensity(date: string): number {
    const mins = minutesByDate.get(date) ?? 0;
    if (mins === 0) return 0;
    if (mins < 25) return 1;
    if (mins < 60) return 2;
    if (mins < 120) return 3;
    return 4;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const remMins    = totalMinutes % 60;
  const activeDays = minutesByDate.size;

  return (
    <main className="stats-shell">
      <div className="grain-overlay" aria-hidden="true" />

      <div className="stats-container">
        {/* ── Page header ──────────────────────────────────────────────── */}
        <div className="stats-header">
          <div className="stats-eyebrow">
            <span className="eyebrow-line" />
            <span>SURVIVAL REPORT // FIELD INTELLIGENCE</span>
          </div>
          <div className="stats-title-row">
            <div>
              <h1 className="stats-h1">FIELD <span>RECORD</span></h1>
              <p className="stats-username-line">
                OPERATIVE: <strong>{username.toUpperCase()}</strong>
              </p>
            </div>
            <div className="stats-nav-buttons">
              <Link to="/leaderboard" className="stats-back-btn stats-back-btn--green">
                ◈ LEADERBOARD
              </Link>
              <Link to="/" className="stats-back-btn">
                ← RETURN TO LOCKDOWN
              </Link>
            </div>
          </div>
        </div>

        {/* ── KPI cards ────────────────────────────────────────────────── */}
        <div className="stats-kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">SESSIONS SURVIVED</span>
            <span className="kpi-value">{totalSessions}</span>
            <span className="kpi-sub">COMPLETED LOCKDOWNS</span>
          </div>
          <div className="kpi-card kpi-card--green">
            <span className="kpi-label">TIME SURVIVED</span>
            <span className="kpi-value">{totalHours}<small>H</small> {remMins}<small>M</small></span>
            <span className="kpi-sub">TOTAL FOCUS TIME</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">CURRENT STREAK</span>
            <span className="kpi-value">{streak}</span>
            <span className="kpi-sub">CONSECUTIVE DAYS</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">ACTIVE DAYS</span>
            <span className="kpi-value">{activeDays}</span>
            <span className="kpi-sub">DAYS WITH SESSIONS</span>
          </div>
        </div>

        {/* ── 28-day activity grid ─────────────────────────────────────── */}
        <section className="stats-section">
          <div className="stats-section-heading">
            <span className="mini-square" />
            <span>28-DAY ACTIVITY MAP</span>
            <span className="heading-rule" />
          </div>
          <div className="activity-grid" role="list" aria-label="28 day activity grid">
            {last28.map((date) => {
              const level   = cellIntensity(date);
              const mins    = minutesByDate.get(date) ?? 0;
              const isToday = date === todayStr();
              return (
                <div
                  key={date}
                  role="listitem"
                  className={`activity-cell activity-cell--l${level} ${isToday ? "activity-cell--today" : ""}`}
                  title={`${shortDate(date)}: ${mins > 0 ? formatMinutes(mins) : "no sessions"}`}
                  aria-label={`${shortDate(date)}: ${mins > 0 ? formatMinutes(mins) : "no sessions"}`}
                >
                  <span className="activity-cell__day">{dayLabel(date)}</span>
                </div>
              );
            })}
          </div>
          <div className="activity-legend" aria-hidden="true">
            <span>LESS</span>
            {[0,1,2,3,4].map((l) => (
              <span key={l} className={`activity-cell activity-cell--l${l} legend-cell`} />
            ))}
            <span>MORE</span>
          </div>
        </section>

        {/* ── Peak day ─────────────────────────────────────────────────── */}
        {peakDate && (
          <section className="stats-section stats-peak">
            <div className="stats-section-heading">
              <span className="mini-square alert-square" />
              <span>PEAK SURVIVAL DAY</span>
              <span className="heading-rule" />
            </div>
            <div className="peak-card">
              <span className="peak-date">{shortDate(peakDate)}</span>
              <span className="peak-divider">—</span>
              <span className="peak-value">{formatMinutes(peakMinutes)}</span>
              <span className="peak-label">OF FOCUSED SURVIVAL</span>
            </div>
          </section>
        )}

        {/* ── Recent sessions log ──────────────────────────────────────── */}
        <section className="stats-section">
          <div className="stats-section-heading">
            <span className="mini-square" />
            <span>RECENT SESSIONS</span>
            <span className="heading-rule" />
            <span className="heading-note">LAST 10 LOCKDOWNS</span>
          </div>

          {recentSessions.length === 0 ? (
            <p className="stats-empty">
              No sessions recorded yet. Complete a lockdown on the timer page to start tracking.
            </p>
          ) : (
            <div className="session-log">
              {recentSessions.map((entry, i) => (
                <div key={i} className="session-log-row">
                  <span className="log-index">{String(i + 1).padStart(2, "0")}</span>
                  <span className="log-date">{shortDate(entry.date)}</span>
                  <div className="log-bar-wrap">
                    <div
                      className="log-bar"
                      style={{ width: `${Math.min(100, (entry.focusMinutes / 60) * 100)}%` }}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="log-duration">{formatMinutes(entry.focusMinutes)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
