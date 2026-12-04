// ─── Auth helpers ─────────────────────────────────────────────────────────────
// Server-only. Thin wrappers around the User model for registration and login.
// All password handling goes through bcryptjs — plain text never touches the DB.

import bcrypt from "bcryptjs";
import { connectDB } from "./db.server.js";
import { SessionLog, User } from "./models.server.js";

/** How many bcrypt rounds to use. 10 is the recommended default. */
const BCRYPT_ROUNDS = 10;

export type AuthResult =
  | { ok: true; userId: string; username: string }
  | { ok: false; error: string };

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

/**
 * Register a new account.
 * Returns the new user's id+username on success, or an error message.
 */
export async function registerUser(
  username: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  await connectDB();

  // Check for duplicate username (case-insensitive via the collation index).
  const existing = await User.findOne(
    { username },
    null,
    { collation: { locale: "en", strength: 2 } },
  ).lean();
  if (existing) {
    return { ok: false, error: "That name is already taken. Someone got here first." };
  }

  const normalizedEmail = email.toLowerCase();
  const existingEmail = await User.findOne({ email: normalizedEmail }).lean();
  if (existingEmail) {
    return { ok: false, error: "An account already uses that email address." };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const user = await User.create({ username, email: normalizedEmail, passwordHash });
    return { ok: true, userId: String(user._id), username: user.username };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return { ok: false, error: "That name or email is already in use." };
    }
    throw error;
  }
}

/**
 * Verify a username or email and password, then return the user on success.
 * Returns an error string if username or password don't match.
 */
export async function loginUser(
  identifier: string,
  password: string,
): Promise<AuthResult> {
  await connectDB();

  const user = await User.findOne(
    {
      $or: [
        { username: identifier },
        { email: identifier.toLowerCase() },
      ],
    },
    null,
    { collation: { locale: "en", strength: 2 } },
  ).lean();

  if (!user?.passwordHash) {
    return { ok: false, error: "Wrong name or password. Try again, if you dare." };
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    return { ok: false, error: "Wrong name or password. Try again, if you dare." };
  }

  return { ok: true, userId: String(user._id), username: user.username };
}

/**
 * Find or create an account for a verified Google identity.
 */
export async function loginWithGoogle(
  googleId: string,
  email: string,
  displayName: string | undefined,
): Promise<AuthResult> {
  await connectDB();

  const normalizedEmail = email.toLowerCase();
  const googleUser = await User.findOne({ googleId }).lean();
  if (googleUser) {
    return { ok: true, userId: String(googleUser._id), username: googleUser.username };
  }

  const emailUser = await User.findOne({ email: normalizedEmail }).lean();
  if (emailUser) {
    return { ok: false, error: "That email already has an account. Sign in with email and password." };
  }

  const candidateBase = (displayName ?? email.split("@")[0])
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 20);
  const usernameBase = candidateBase.length >= 2 ? candidateBase : "survivor";

  for (let suffix = 0; suffix < 1000; suffix += 1) {
    const suffixText = suffix === 0 ? "" : `_${suffix}`;
    const username = `${usernameBase.slice(0, 24 - suffixText.length)}${suffixText}`;
    const existingUsername = await User.findOne(
      { username },
      null,
      { collation: { locale: "en", strength: 2 } },
    ).lean();
    if (existingUsername) continue;

    try {
      const user = await User.create({
        username,
        email: normalizedEmail,
        googleId,
      });
      return { ok: true, userId: String(user._id), username: user.username };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;

      const concurrentGoogleUser = await User.findOne({ googleId }).lean();
      if (concurrentGoogleUser) {
        return {
          ok: true,
          userId: String(concurrentGoogleUser._id),
          username: concurrentGoogleUser.username,
        };
      }

      const emailConflict = await User.findOne({ email: normalizedEmail }).lean();
      if (emailConflict) {
        return { ok: false, error: "That email already has an account. Sign in with email and password." };
      }
    }
  }

  return { ok: false, error: "Could not create a survivor account. Please try again." };
}

/**
 * Update a user's aggregate stats after a completed focus session.
 * Also appends an entry to the SessionLog collection.
 * Called from the home route's action when a session completes.
 */
export async function recordSession(
  userId: string,
  username: string,
  focusMinutes: number,
  date: string, // "YYYY-MM-DD"
): Promise<void> {
  await connectDB();

  // Append the individual session log entry.
  await SessionLog.create({ userId, username, focusMinutes, date });

  // Update the aggregate user document.
  // Streak logic: same day → no change; yesterday → +1; older → reset to 1.
  const user = await User.findById(userId).lean();
  if (!user) return;

  const yesterday = (() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  })();

  let newStreak = user.streak ?? 0;
  if (user.lastSessionDate === date) {
    // Same day — streak already counted.
  } else if (user.lastSessionDate === yesterday) {
    newStreak += 1;
  } else {
    newStreak = 1;
  }

  await User.findByIdAndUpdate(userId, {
    $inc: { totalSessions: 1, totalMinutes: focusMinutes },
    $set: { streak: newStreak, lastSessionDate: date },
  });
}
