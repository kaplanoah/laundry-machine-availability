/**
 * Requests to be texted once when the washing machine finishes. A watch lasts until that text goes out, the
 * person texts STOP, or WATCH_EXPIRES_MS passes, whichever comes first.
 */

/** How often the store looks at watched machines while any watch is open. */
export const WATCH_CHECK_MS = 60_000;

/** Long enough for any cycle; past it, the watch ends with a text saying so. */
export const WATCH_EXPIRES_MS = 4 * 60 * 60 * 1000;

/** How long after a reply offers a text that "ok" or "thanks" still answers it. */
export const WATCH_OFFER_MS = 30 * 60 * 1000;

/**
 * Phrases that ask to be texted when the washing machine is done, anywhere in a text, like
 * "notify me" or "let me know".
 */
const WATCH_PHRASE = /\b(notify|alert|remind|let me know|tell me when|text me when|ping me)\b/i;

/** Words that clearly say yes. A yes counts without an offer, since the Siri Shortcut sends YES. */
const YES_WORDS = /\b(yes|yeah|yea|yep|yup|ya|sure|please|pls)\b/i;

/**
 * A text that is only a yes or an acknowledgement, like "Yes please", "Yeah" or "Ok thanks", with
 * nothing else in it. A text that goes on to ask something, like "ok, is it done?", isn't a yes.
 */
const AGREEMENT_WORD =
  "(?:yes|yeah|yea|yep|yup|ya|sure|please|pls|ok|okay|k|kk|sounds good|cool|great|perfect|thanks|thank you|thx|ty)";
// Words must be split by spaces or punctuation, so each text can be read only one way and the
// match stays fast however long the text.
const ONLY_AGREEMENT = new RegExp(
  `^\\s*${AGREEMENT_WORD}(?:[\\s,.!]+${AGREEMENT_WORD})*[\\s,.!]*$`,
  "i",
);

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
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sms_watch_offers (phone_number TEXT PRIMARY KEY, offered_at INTEGER NOT NULL)",
  );
}

/**
 * Whether a text asks to be told when the washing machine is done: "request" for a clear ask,
 * "acknowledgement" for one that counts only right after an offer, or null for neither.
 * @param {string} body
 * @returns {"request" | "acknowledgement" | null}
 */
export function readWatchAnswer(body) {
  if (DECLINE.test(body)) return null;
  if (WATCH_PHRASE.test(body)) return "request";
  if (!ONLY_AGREEMENT.test(body)) return null;
  return YES_WORDS.test(body) ? "request" : "acknowledgement";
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
 * Notes that a reply offered a number a text when the cycle ends, so "ok" can answer it. The
 * store's alarm deletes it once it can no longer be answered (`purgeOldWatchOffers`).
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @param {number} now
 */
export function recordWatchOffer(sql, phoneNumber, now) {
  sql.exec(
    "INSERT OR REPLACE INTO sms_watch_offers (phone_number, offered_at) VALUES (?, ?)",
    phoneNumber,
    now,
  );
}

/**
 * Deletes offers too old to answer, and says when the next one will be, or null for none left.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {number} now
 * @returns {number | null}
 */
export function purgeOldWatchOffers(sql, now) {
  sql.exec("DELETE FROM sms_watch_offers WHERE offered_at <= ?", now - WATCH_OFFER_MS);
  const [oldest] = sql
    .exec("SELECT offered_at FROM sms_watch_offers ORDER BY offered_at LIMIT 1")
    .toArray();
  return oldest === undefined ? null : Number(oldest.offered_at) + WATCH_OFFER_MS;
}

/**
 * Uses up a number's offer, and says whether one was made within WATCH_OFFER_MS, so an "ok"
 * answers at most one offer.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @param {number} now
 */
export function claimWatchOffer(sql, phoneNumber, now) {
  const offers = sql
    .exec("DELETE FROM sms_watch_offers WHERE phone_number = ? RETURNING offered_at", phoneNumber)
    .toArray();
  return offers.some((offer) => Number(offer.offered_at) > now - WATCH_OFFER_MS);
}

/**
 * Ends a number's watch and any open offer of one. Returns how many were deleted.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 */
export function forgetWatch(sql, phoneNumber) {
  const watches = sql
    .exec("DELETE FROM sms_watches WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray();
  const offers = sql
    .exec("DELETE FROM sms_watch_offers WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray();
  return watches.length + offers.length;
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
