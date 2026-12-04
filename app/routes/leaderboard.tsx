// ─── Leaderboard page ─────────────────────────────────────────────────────────
// Shows two rankings:
//   • Global — top 20 users by total focus minutes (all time)
//   • Local  — top 20 users by focus minutes recorded today
//
// Server-rendered via a loader that queries MongoDB.
// No login required to VIEW the leaderboard; logged-in users are highlighted.
import { useLoaderData, Link } from "react-router";
import type { Route } from "./+types/leaderboard";
import { getUserSession } from "../lib/session.server.js";
import { connectDB } from "../lib/db.server.js";
import { User, SessionLog } from "../lib/models.server.js";

// ── Page meta ────────────────────────────────────────────────────────────────
export function meta({}: Route.MetaArgs) {
  return [
    { title: "LAST LIGHT — Survivor Rankings" },
    { name: "description", content: "Who has survived the longest? Local daily and global survivor rankings." },
  ];
}

// ── Loader ───────────────────────────────────────────────────────────────────
export async function loader({ request }: Route.LoaderArgs) {
  // Check if the viewer is logged in (optional — just for highlighting).
  const session = await getUserSession(request);

  await connectDB();

  // ── Global leaderboard — top 20 by total focus minutes ──────────────────
  const globalRaw = await User.find({}, { username: 1, totalMinutes: 1, totalSessions: 1, streak: 1 })
    .sort({ totalMinutes: -1 })
    .limit(20)
    .lean();

  const globalBoard = globalRaw.map((u, i) => ({
    rank:     i + 1,
    username: u.username,
    minutes:  u.totalMinutes ?? 0,
    sessions: u.totalSessions ?? 0,
    streak:   u.streak ?? 0,
  }));

  // ── Local leaderboard — top 20 by focus minutes TODAY ───────────────────
  const today = new Date().toISOString().slice(0, 10);

  // Aggregate: sum focusMinutes per username for today's date.
  const localAgg = await SessionLog.aggregate<{ _id: string; totalMinutes: number; sessions: number }>([
    { $match: { date: today } },
    {
      $group: {
        _id:          "$username",
        totalMinutes: { $sum: "$focusMinutes" },
        sessions:     { $sum: 1 },
      },
    },
    { $sort: { totalMinutes: -1 } },
    { $limit: 20 },
  ]);

  const localBoard = localAgg.map((u, i) => ({
    rank:     i + 1,
    username: u._id,
    minutes:  u.totalMinutes,
    sessions: u.sessions,
  }));

  return {
    globalBoard,
    localBoard,
    today,
    currentUser: session?.username ?? null,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatMinutes(total: number) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Medal emoji for the top 3 positions. */
function rankIcon(rank: number): string {
  if (rank === 1) return "①";
  if (rank === 2) return "②";
  if (rank === 3) return "③";
  return String(rank).padStart(2, "0");
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Leaderboard() {
  const { globalBoard, localBoard, today, currentUser } = useLoaderData<typeof loader>();

  // Format "today" nicely.
  const [, m, d] = today.split("-");
  const todayLabel = `${d}/${m}`;

  return (
    <main className="stats-shell">
      <div className="grain-overlay" aria-hidden="true" />

      <div className="stats-container">
        {/* ── Page header ──────────────────────────────────────────────── */}
        <div className="stats-header">
          <div className="stats-eyebrow">
            <span className="eyebrow-line" />
            <span>SURVIVOR RANKINGS // WHO HELD THE LINE LONGEST</span>
          </div>
          <div className="stats-title-row">
            <div>
              <h1 className="stats-h1">RANKINGS</h1>
              <p className="stats-username-line" style={{ color: "var(--red)", opacity: 0.7 }}>
                THE DEAD REMEMBER YOUR NAME
              </p>
            </div>
            <div className="stats-nav-buttons">
              {currentUser && (
                <Link to="/stats" className="stats-back-btn stats-back-btn--green">
                  ◈ MY RECORD
                </Link>
              )}
              <Link to="/" className="stats-back-btn">
                ← RETURN TO LOCKDOWN
              </Link>
            </div>
          </div>
        </div>

        <div className="leaderboard-grid">
          {/* ── Global rankings ────────────────────────────────────────── */}
          <section className="stats-section leaderboard-section">
            <div className="stats-section-heading">
              <span className="mini-square alert-square" />
              <span>GLOBAL SURVIVAL — ALL TIME</span>
              <span className="heading-rule" />
            </div>

            {globalBoard.length === 0 ? (
              <p className="stats-empty">No survivors on record yet.</p>
            ) : (
              <div className="leaderboard-table">
                <div className="lb-header">
                  <span>RANK</span>
                  <span>OPERATIVE</span>
                  <span>TIME</span>
                  <span>SESSIONS</span>
                  <span>STREAK</span>
                </div>
                {globalBoard.map((row) => (
                  <div
                    key={row.username}
                    className={`lb-row ${row.username === currentUser ? "lb-row--you" : ""} ${row.rank <= 3 ? "lb-row--top" : ""}`}
                  >
                    <span className={`lb-rank lb-rank--${row.rank <= 3 ? row.rank : "default"}`}>
                      {rankIcon(row.rank)}
                    </span>
                    <span className="lb-name">
                      {row.username}
                      {row.username === currentUser && (
                        <span className="lb-you-badge">YOU</span>
                      )}
                    </span>
                    <span className="lb-value lb-value--green">{formatMinutes(row.minutes)}</span>
                    <span className="lb-value">{row.sessions}</span>
                    <span className="lb-value lb-value--streak">{row.streak}d</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ── Local rankings ─────────────────────────────────────────── */}
          <section className="stats-section leaderboard-section">
            <div className="stats-section-heading">
              <span className="mini-square" />
              <span>LOCAL SURVIVAL — {todayLabel} UTC</span>
              <span className="heading-rule" />
            </div>

            {localBoard.length === 0 ? (
              <p className="stats-empty">
                No sessions recorded today yet. Be the first to hold the line.
              </p>
            ) : (
              <div className="leaderboard-table">
                <div className="lb-header">
                  <span>RANK</span>
                  <span>OPERATIVE</span>
                  <span>TODAY</span>
                  <span>SESSIONS</span>
                </div>
                {localBoard.map((row) => (
                  <div
                    key={row.username}
                    className={`lb-row ${row.username === currentUser ? "lb-row--you" : ""} ${row.rank <= 3 ? "lb-row--top" : ""}`}
                  >
                    <span className={`lb-rank lb-rank--${row.rank <= 3 ? row.rank : "default"}`}>
                      {rankIcon(row.rank)}
                    </span>
                    <span className="lb-name">
                      {row.username}
                      {row.username === currentUser && (
                        <span className="lb-you-badge">YOU</span>
                      )}
                    </span>
                    <span className="lb-value lb-value--green">{formatMinutes(row.minutes)}</span>
                    <span className="lb-value">{row.sessions}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
