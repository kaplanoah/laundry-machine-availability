/**
 * The slice of a Durable Object's SQLite storage that the attempt log uses. Node's node:sqlite
 * stands in for it in tests.
 * @typedef {object} SqlStorage
 * @property {(query: string, ...bindings: (string | number)[]) => { toArray(): Record<string, unknown>[] }} exec
 */

/** How many wrong access codes one client may send before it has to wait. */
export const MAX_FAILED_ATTEMPTS = 5;

/** How long a wrong access code counts against the client that sent it. */
export const FAILURE_WINDOW_MS = 10 * 60 * 1000;

/** @param {SqlStorage} sql */
export function createAttemptsTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS failed_attempts (client TEXT NOT NULL, attempted_at INTEGER NOT NULL)",
  );
  sql.exec(
    "CREATE INDEX IF NOT EXISTS failed_attempts_by_client ON failed_attempts (client, attempted_at)",
  );
}

/**
 * Forgets failures older than the window, then counts the client's recent ones.
 * @param {SqlStorage} sql
 * @param {string} client
 * @param {number} now
 */
export function countRecentFailures(sql, client, now) {
  sql.exec("DELETE FROM failed_attempts WHERE attempted_at <= ?", now - FAILURE_WINDOW_MS);
  const [row] = sql
    .exec("SELECT COUNT(*) AS failures FROM failed_attempts WHERE client = ?", client)
    .toArray();
  return Number(row?.failures ?? 0);
}

/**
 * @param {SqlStorage} sql
 * @param {string} client
 * @param {number} now
 */
export function recordFailure(sql, client, now) {
  sql.exec("INSERT INTO failed_attempts (client, attempted_at) VALUES (?, ?)", client, now);
}
