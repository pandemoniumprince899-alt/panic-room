// ─── Progress / Stats page ────────────────────────────────────────────────
// Displays the survivor's full history: total sessions, time survived,
// daily streak, a 28-day activity grid, and a per-day session breakdown.
// All data is read from localStorage — the same keys written by home.tsx.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/stats";

// ── Page meta ───────────────────────────────────────────────────────────────
export function meta({}: Route.MetaArgs) {
  return [
    { title: "LAST LIGHT — Survival Report" },
    { name: "description", content: "Your full survival record. How long have you held the line?" },
  ];
}

// ── localStorage keys (must match home.tsx) ─────────────────────────────────
const STORAGE_KEY      = "last-light-survival-record";  // aggregate totals
const LOG_KEY          = "last-light-session-log";       // daily session log
const SESSION_KEY      = "last-light-session";           // current user session

// ── Types ────────────────────────────────────────────────────────────────────
type SurvivalRecord = {
  sessions: number;
  minutes: number;
  streak: number;
  lastSessionDate: string | null;
};

// One entry per completed focus session
type SessionLogEntry = {
  date: string;        // "YYYY-MM-DD"
  focusMinutes: number;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Format a minute count as "Xh Ym". */
function formatMinutes(total: number) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Return the ISO date string for N days ago. */
function dateNDaysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Return today's ISO date string. */
function today(): string {
  return dateNDaysAgo(0);
}

/** Abbreviate a day label for the grid header. */
function dayLabel(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return ["SU","MO","TU","WE","TH","FR","SA"][d.getDay()];
}

/** Return "DD/MM" from an ISO date string. */
function shortDate(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return `${d}/${m}`;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Stats() {
  // Loaded from localStorage
  const [record, setRecord] = useState<SurvivalRecord | null>(null);
  const [log, setLog] = useState<SessionLogEntry[]>([]);
  const [username, setUsername] = useState<string | null>(null);

  // Build the last 28 days date array (oldest → newest)
  const last28 = Array.from({ length: 28 }, (_, i) => dateNDaysAgo(27 - i));

  // Load all data on mount
  useEffect(() => {
    // ── Current user ──────────────────────────────────────────────────────
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (raw) {
        const session = JSON.parse(raw) as { username?: string };
        if (session?.username) setUsername(session.username);
      }
    } catch { /* ignore */ }

    // ── Aggregate record ──────────────────────────────────────────────────
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SurvivalRecord;
        if (parsed && typeof parsed.sessions === "number") setRecord(parsed);
      }
    } catch { /* ignore */ }

    // ── Session log ───────────────────────────────────────────────────────
    try {
      const raw = window.localStorage.getItem(LOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setLog(parsed as SessionLogEntry[]);
      }
    } catch { /* ignore */ }
  }, []);

  // ── Derived stats ────────────────────────────────────────────────────────

  // Map date → total focus minutes that day
  const minutesByDate = new Map<string, number>();
  for (const entry of log) {
    minutesByDate.set(entry.date, (minutesByDate.get(entry.date) ?? 0) + entry.focusMinutes);
  }

  // Peak day (most focused in a single day)
  let peakDate = "";
  let peakMinutes = 0;
  for (const [date, mins] of minutesByDate) {
    if (mins > peakMinutes) { peakDate = date; peakMinutes = mins; }
  }

  // Most recent 10 sessions in reverse chronological order
  const recentSessions = [...log].reverse().slice(0, 10);

  // Colour intensity for the activity grid cell
  function cellIntensity(date: string): number {
    const mins = minutesByDate.get(date) ?? 0;
    if (mins === 0) return 0;
    if (mins < 25) return 1;
    if (mins < 60) return 2;
    if (mins < 120) return 3;
    return 4;
  }

  const totalHours = Math.floor((record?.minutes ?? 0) / 60);
  const totalMins  = (record?.minutes ?? 0) % 60;
  const activeDays = minutesByDate.size;

  // ── Render ───────────────────────────────────────────────────────────────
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
              <h1 className="stats-h1">
                FIELD <span>RECORD</span>
              </h1>
              {username && (
                <p className="stats-username-line">
                  OPERATIVE: <strong>{username.toUpperCase()}</strong>
                </p>
              )}
            </div>
            <Link to="/" className="stats-back-btn">
              ← RETURN TO LOCKDOWN
            </Link>
          </div>
        </div>

        {/* ── Top KPI cards ────────────────────────────────────────────── */}
        <div className="stats-kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">SESSIONS SURVIVED</span>
            <span className="kpi-value">{record?.sessions ?? 0}</span>
            <span className="kpi-sub">COMPLETED LOCKDOWNS</span>
          </div>
          <div className="kpi-card kpi-card--green">
            <span className="kpi-label">TIME SURVIVED</span>
            <span className="kpi-value">{totalHours}<small>H</small> {totalMins}<small>M</small></span>
            <span className="kpi-sub">TOTAL FOCUS TIME</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">CURRENT STREAK</span>
            <span className="kpi-value">{record?.streak ?? 0}</span>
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
              const level = cellIntensity(date);
              const mins = minutesByDate.get(date) ?? 0;
              const isToday = date === today();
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
          {/* Legend */}
          <div className="activity-legend" aria-hidden="true">
            <span>LESS</span>
            <span className="activity-cell activity-cell--l0 legend-cell" />
            <span className="activity-cell activity-cell--l1 legend-cell" />
            <span className="activity-cell activity-cell--l2 legend-cell" />
            <span className="activity-cell activity-cell--l3 legend-cell" />
            <span className="activity-cell activity-cell--l4 legend-cell" />
            <span>MORE</span>
          </div>
        </section>

        {/* ── Peak day callout ─────────────────────────────────────────── */}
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
                  <span className="log-index">{String(recentSessions.length - i).padStart(2, "0")}</span>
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

        {/* ── Empty state if no data at all ────────────────────────────── */}
        {!record && (
          <div className="stats-empty-state">
            <p>No survival data found.</p>
            <Link to="/" className="stats-back-btn">Start your first lockdown →</Link>
          </div>
        )}
      </div>
    </main>
  );
}
