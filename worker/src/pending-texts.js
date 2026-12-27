import { readTextingStatus } from "./consents.js";
import { trySendText } from "./twilio-send.js";

/** @typedef {import("./attempts.js").SqlStorage} SqlStorage */
/**
 * @typedef {object} QueuedText
 * @property {string} phoneId
 * @property {string} body
 */

const RETRY_MS = 60_000;
const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 10;

/** @param {SqlStorage} sql */
export function createPendingTextsTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS pending_texts (id INTEGER PRIMARY KEY AUTOINCREMENT, phone_number TEXT NOT NULL, body TEXT NOT NULL, owner_only INTEGER NOT NULL, due_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0)",
  );
}

/**
 * @param {SqlStorage} sql
 * @param {QueuedText[]} texts
 * @param {boolean} ownerOnly
 * @param {number} now
 */
export function queueTexts(sql, texts, ownerOnly, now) {
  for (const { phoneId, body } of texts) {
    sql.exec(
      "INSERT INTO pending_texts (phone_number, body, owner_only, due_at) VALUES (?, ?, ?, ?)",
      phoneId,
      body,
      Number(ownerOnly),
      now,
    );
  }
}

/**
 * @param {SqlStorage} sql
 * @param {string} phoneId
 */
export function forgetPendingTexts(sql, phoneId) {
  return sql.exec("DELETE FROM pending_texts WHERE phone_number = ? RETURNING 1", phoneId).toArray()
    .length;
}

/** @param {SqlStorage} sql */
export function findNextTextAttempt(sql) {
  const [row] = sql.exec("SELECT MIN(due_at) AS next FROM pending_texts").toArray();
  return typeof row?.next === "number" ? row.next : null;
}

/**
 * Whether a queued text may still go out: the number is still signed up, and an owner-only alert
 * still goes to the current owner.
 * @param {SqlStorage} sql
 * @param {string} phoneId
 * @param {boolean} ownerOnly
 * @param {string | null} owner The owner's phone id.
 */
function isStillWanted(sql, phoneId, ownerOnly, owner) {
  if (ownerOnly && phoneId !== owner) return false;
  return readTextingStatus(sql, phoneId) === "signed-up";
}

/**
 * Sends the texts that are due, retrying temporary Twilio errors, and drops any that can no longer
 * go out.
 * @param {SqlStorage} sql
 * @param {number} now
 * @param {typeof fetch} fetcher
 * @param {import("./twilio-send.js").TwilioSender | null} sender
 * @param {string | null} owner The owner's phone id.
 * @param {(phoneId: string) => string | null} readPhoneNumber
 * @param {(at: number) => Promise<void>} scheduleAlarmBy
 */
export async function sendPendingTexts(
  sql,
  now,
  fetcher,
  sender,
  owner,
  readPhoneNumber,
  scheduleAlarmBy,
) {
  const due = sql
    .exec(
      "SELECT id FROM pending_texts WHERE due_at <= ? ORDER BY due_at, id LIMIT ?",
      now,
      BATCH_SIZE,
    )
    .toArray();
  if (due.length === 0) return;
  // Arm a wakeup before calling out so the rest of the queue survives an interrupted alarm.
  await scheduleAlarmBy(now + RETRY_MS);
  for (const { id } of due) {
    const key = Number(id);
    const [text] = sql
      .exec(
        "UPDATE pending_texts SET attempts = attempts + 1, due_at = ? WHERE id = ? AND due_at <= ? RETURNING phone_number, body, owner_only, attempts",
        now + RETRY_MS,
        key,
        now,
      )
      .toArray();
    if (text === undefined) continue;
    const phoneId = String(text.phone_number);
    const phoneNumber = readPhoneNumber(phoneId);
    if (phoneNumber === null) console.warn("A queued text was dropped: its number can't be read.");
    const attempts = Number(text.attempts);
    const sendable =
      phoneNumber !== null &&
      attempts <= MAX_ATTEMPTS &&
      isStillWanted(sql, phoneId, text.owner_only === 1, owner);
    let result = "failed";
    if (sendable) {
      result =
        sender === null
          ? "retry"
          : await trySendText(fetcher, sender, phoneNumber, String(text.body));
    }
    if (result !== "retry" || attempts >= MAX_ATTEMPTS) {
      sql.exec("DELETE FROM pending_texts WHERE id = ?", key);
    }
  }
}
