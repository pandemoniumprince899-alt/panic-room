// ─── Mongoose models ─────────────────────────────────────────────────────────
// Server-only. Defines the two MongoDB collections the app uses:
//   • users       — one document per registered account
//   • sessionlogs — one document per completed focus round (many per user)
//
// Mongoose caches compiled models on `mongoose.models` so calling `model()`
// twice during hot-reloads doesn't throw "Cannot overwrite model once compiled".

import mongoose, { type InferSchemaType } from "mongoose";

// ── User ─────────────────────────────────────────────────────────────────────

const userSchema = new mongoose.Schema(
  {
    /** Unique display name chosen at registration (case-insensitive index). */
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 24,
    },
    /** Optional for accounts created with Google. */
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    googleId: { type: String },
    /** bcrypt hash of the user's password. Never store plain text. */
    passwordHash: {
      type: String,
    },
    // ── Aggregate stats (denormalized for fast leaderboard queries) ──────────
    /** Total number of completed focus sessions. */
    totalSessions: { type: Number, default: 0 },
    /** Total focus minutes survived across all sessions. */
    totalMinutes: { type: Number, default: 0 },
    /** Current daily consecutive-session streak. */
    streak: { type: Number, default: 0 },
    /** ISO date string of the last session completion (YYYY-MM-DD). */
    lastSessionDate: { type: String, default: null },
  },
  {
    // Automatically adds `createdAt` and `updatedAt` timestamps.
    timestamps: true,
  },
);

// Enforce case-insensitive uniqueness in the database, including concurrent registrations.
userSchema.index(
  { username: 1 },
  { unique: true, collation: { locale: "en", strength: 2 } },
);
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });

export type UserDoc = InferSchemaType<typeof userSchema>;

// Guard against model re-compilation during hot-reloads.
export const User =
  (mongoose.models["User"] as mongoose.Model<UserDoc>) ??
  mongoose.model<UserDoc>("User", userSchema);

// ── Session Log ───────────────────────────────────────────────────────────────

const sessionLogSchema = new mongoose.Schema(
  {
    /** Reference to the User who completed this session. */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    /** Denormalized username for leaderboard queries without a join. */
    username: { type: String, required: true },
    /** Focus minutes for this single completed round. */
    focusMinutes: { type: Number, required: true },
    /** ISO date string on which the session was completed (YYYY-MM-DD). */
    date: { type: String, required: true, index: true },
  },
  { timestamps: true },
);

export type SessionLogDoc = InferSchemaType<typeof sessionLogSchema>;

export const SessionLog =
  (mongoose.models["SessionLog"] as mongoose.Model<SessionLogDoc>) ??
  mongoose.model<SessionLogDoc>("SessionLog", sessionLogSchema);
