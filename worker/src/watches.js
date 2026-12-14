/**
 * Requests to be texted once when the washing machine finishes. A watch lasts until that text goes out, the
 * person texts STOP, or WATCH_EXPIRES_MS passes, whichever comes first.
 */

/** How often the store looks at watched machines while any watch is open. */
export const WATCH_CHECK_MS = 60_000;

/** Long enough for any cycle; past it, the watch ends with a text saying so. */
export const WATCH_EXPIRES_MS = 4 * 60 * 60 * 1000;

/**
 * Words that ask to be texted when the washing machine is done: a plain yes to the status reply's
 * question, like "Yes", "Yeah" or "Ok thanks", or a phrase like "notify me" or "let me know".
 */
const WATCH_REQUEST =
  /^\s*(yes|yeah|yea|yep|yup|ya|yes please|sure|ok|okay|k|kk|please|pls|sounds good|thanks|thank you|thx|ty)\b|\b(notify|alert|remind|let me know|tell me when|text me when|ping me)\b/i;

/** Words that turn a reply down, like "no thanks" or "ok, not now", even when it starts with ok. */
const DECLINE = /\b(no|nah|nope|not|don't|dont|never mind|nevermind)\b/i;

/**
 * What to text a watcher, and to whom.
 * @typedef {object} WatchText
 * @property {string} phoneNumber
 * @property {"finished" | "expired"} reason
 */

/** @param {import("./attempts.js").SqlStorage} sql */
export function createWatchesTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sms_watches (phone_number TEXT PRIMARY KEY, sensor TEXT NOT NULL, requested_at INTEGER NOT NULL)",
  );
}

/**
 * Whether a text asks to be told when the washing machine is done.
 * @param {string} body
 */
export function isWatchRequest(body) {
  return WATCH_REQUEST.test(body) && !DECLINE.test(body);
}

/**
 * Whether watching makes sense now: only while a cycle runs, since an available or finished machine has
 * nothing to wait for and an unknown one may never report an end.
 * @param {import("./machine-status.js").MachineStatus} status
 */
export function canWatch(status) {
  return status.kind === "running";
}

/**
 * Opens a watch, or restarts one, for a number. Each number has at most one.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @param {string} sensor
 * @param {number} now
 */
export function recordWatch(sql, phoneNumber, sensor, now) {
  sql.exec(
    "INSERT OR REPLACE INTO sms_watches (phone_number, sensor, requested_at) VALUES (?, ?, ?)",
    phoneNumber,
    sensor,
    now,
  );
}

/**
 * Ends a number's watch, if it has one. Returns how many were deleted.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 */
export function forgetWatch(sql, phoneNumber) {
  return sql
    .exec("DELETE FROM sms_watches WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray().length;
}

/**
 * The sensors someone is watching.
 * @param {import("./attempts.js").SqlStorage} sql
 * @returns {string[]}
 */
export function listWatchedSensors(sql) {
  return sql
    .exec("SELECT DISTINCT sensor FROM sms_watches ORDER BY sensor")
    .toArray()
    .map((row) => String(row.sensor));
}

/**
 * Ends the watches on a sensor that are due a text, and says what each should get: every watch
 * once the cycle is over, and otherwise only those open past WATCH_EXPIRES_MS. Deleting as it
 * answers means each watch is texted at most once.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} sensor
 * @param {import("./machine-status.js").MachineStatus} status
 * @param {number} now
 * @returns {WatchText[]}
 */
export function takeDueWatches(sql, sensor, status, now) {
  if (status.kind === "finished" || status.kind === "available") {
    return sql
      .exec("DELETE FROM sms_watches WHERE sensor = ? RETURNING phone_number", sensor)
      .toArray()
      .map((row) => ({ phoneNumber: String(row.phone_number), reason: "finished" }));
  }
  return sql
    .exec(
      "DELETE FROM sms_watches WHERE sensor = ? AND requested_at <= ? RETURNING phone_number",
      sensor,
      now - WATCH_EXPIRES_MS,
    )
    .toArray()
    .map((row) => ({ phoneNumber: String(row.phone_number), reason: "expired" }));
}
