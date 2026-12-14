import { hashClientAddress } from "./access.js";

/**
 * The slice of a Durable Object's SQLite storage that the store's plain functions use. Node's
 * node:sqlite stands in for it in tests.
 * @typedef {object} SqlStorage
 * @property {(query: string, ...bindings: (string | number)[]) => { toArray(): Record<string, unknown>[] }} exec
 */

/**
 * The secret a code is checked against. Each has its own limits, so wrong guesses at one code,
 * like the household's ACCESS_CODE, never hold off another, like the bridge's BRIDGE_KEY.
 * @typedef {"ACCESS_CODE" | "BRIDGE_KEY" | "ADMIN_CODE"} CodeName
 */

/** How many wrong tries at a code one client may make in the window before it has to wait. */
export const MAX_FAILED_ATTEMPTS = 5;

/**
 * How many wrong tries at a code all clients together may make in the window. Someone with many
 * addresses can't get more guesses than this, at the cost of making everyone who uses that code
 * wait while it lasts.
 */
export const MAX_FAILED_ATTEMPTS_OVERALL = 50;

/** How long a wrong access code counts against the client that sent it. */
export const FAILURE_WINDOW_MS = 10 * 60 * 1000;

/** @param {SqlStorage} sql */
export function createAttemptsTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS failed_attempts (client TEXT NOT NULL, attempted_at INTEGER NOT NULL)",
  );
  const columns = sql
    .exec("PRAGMA table_info(failed_attempts)")
    .toArray()
    .map((column) => column.name);
  // Attempts logged before codes had their own limits expire within the window, so they can sit
  // under no code's name until then.
  if (!columns.includes("code_name")) {
    sql.exec("ALTER TABLE failed_attempts ADD COLUMN code_name TEXT NOT NULL DEFAULT ''");
  }
  sql.exec("DROP INDEX IF EXISTS failed_attempts_by_client");
  sql.exec(
    "CREATE INDEX IF NOT EXISTS failed_attempts_by_code ON failed_attempts (code_name, client, attempted_at)",
  );
  sql.exec("CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
}

/**
 * The key that client addresses are hashed with. It's made at random the first time and never
 * leaves the store, so a hash can't be matched to an address by hashing every possible one.
 * @param {SqlStorage} sql
 */
function readClientHashKey(sql) {
  const [row] = sql.exec("SELECT value FROM settings WHERE name = 'client_hash_key'").toArray();
  if (row) return String(row.value);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  sql.exec("INSERT INTO settings (name, value) VALUES ('client_hash_key', ?)", key);
  return key;
}

/**
 * Forgets attempts older than the window. Returns when the oldest one left will expire, or null
 * when none are left.
 * @param {SqlStorage} sql
 * @param {number} now
 */
export function purgeOldAttempts(sql, now) {
  sql.exec("DELETE FROM failed_attempts WHERE attempted_at <= ?", now - FAILURE_WINDOW_MS);
  const [row] = sql.exec("SELECT MIN(attempted_at) AS oldest FROM failed_attempts").toArray();
  return typeof row?.oldest === "number" ? row.oldest + FAILURE_WINDOW_MS : null;
}

/**
 * Counts an attempt at a code against a client before the code is checked, so parallel requests
 * can't all slip under the limit. Returns the attempt's id, to forget it if the code turns out
 * right, or null when the client, or everyone trying that code, has to wait.
 * @param {SqlStorage} sql
 * @param {CodeName} codeName
 * @param {string} address The client's internet address, grouped as `groupClientAddress` does.
 * @param {number} now
 * @returns {Promise<number | null>}
 */
export async function beginAttempt(sql, codeName, address, now) {
  const client = await hashClientAddress(address, readClientHashKey(sql));
  // From here on nothing awaits, so no other request can run between the count and the insert.
  purgeOldAttempts(sql, now);
  const [counts] = sql
    .exec(
      "SELECT COUNT(*) AS overall, COALESCE(SUM(client = ?), 0) AS mine FROM failed_attempts WHERE code_name = ?",
      client,
      codeName,
    )
    .toArray();
  if (Number(counts.mine) >= MAX_FAILED_ATTEMPTS) return null;
  if (Number(counts.overall) >= MAX_FAILED_ATTEMPTS_OVERALL) return null;
  const [row] = sql
    .exec(
      "INSERT INTO failed_attempts (code_name, client, attempted_at) VALUES (?, ?, ?) RETURNING rowid AS id",
      codeName,
      client,
      now,
    )
    .toArray();
  return Number(row.id);
}

/**
 * Forgets an attempt whose code was right, so it doesn't count as a failure.
 * @param {SqlStorage} sql
 * @param {number} attemptId
 */
export function forgetAttempt(sql, attemptId) {
  sql.exec("DELETE FROM failed_attempts WHERE rowid = ?", attemptId);
}
