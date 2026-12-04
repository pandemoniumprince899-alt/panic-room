// ─── MongoDB connection singleton ────────────────────────────────────────────
// This file is ONLY ever imported in server-side code (loaders/actions).
// The `.server.ts` suffix tells Vite/React Router to exclude it from the
// client bundle entirely — never import it from a component.
//
// We use a module-level cache (`_conn`) so the connection is reused across
// hot-reloads in development and across requests in production (the server
// process is long-lived). Without this every request would open a fresh
// connection and quickly exhaust the MongoDB connection pool.

import mongoose from "mongoose";

// Module-level connection cache — survives hot-reloads on the same Node process.
let _conn: typeof mongoose | null = null;

/**
 * Returns a connected Mongoose instance.
 * Reuses the existing connection if one is already open.
 */
export async function connectDB(): Promise<typeof mongoose> {
  if (_conn && mongoose.connection.readyState === 1) {
    return _conn;
  }

  const mongoUri = process.env["MONGODB_URI"];
  if (!mongoUri) {
    throw new Error("MONGODB_URI must be set to connect to the account database.");
  }

  if (mongoose.connection.readyState === 0) {
    _conn = await mongoose.connect(mongoUri);
  } else {
    // Connection is in progress (readyState 2) — wait for it.
    await new Promise<void>((resolve, reject) => {
      mongoose.connection.once("open", resolve);
      mongoose.connection.once("error", reject);
    });
    _conn = mongoose;
  }

  return _conn;
}
