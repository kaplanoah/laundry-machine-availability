import { readTextingStatus } from "./consents.js";
import { trySendText } from "./twilio-send.js";

/** @typedef {import("./attempts.js").SqlStorage} SqlStorage */
/** @typedef {import("./twilio-send.js").OutgoingText} OutgoingText */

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
 * @param {OutgoingText[]} texts
 * @param {boolean} ownerOnly
 * @param {number} now
 */
export function queueTexts(sql, texts, ownerOnly, now) {
  for (const { phoneNumber, body } of texts) {
    sql.exec(
      "INSERT INTO pending_texts (phone_number, body, owner_only, due_at) VALUES (?, ?, ?, ?)",
      phoneNumber,
      body,
      Number(ownerOnly),
      now,
    );
  }
}

/**
 * @param {SqlStorage} sql
 * @param {string} phoneNumber
 */
export function forgetPendingTexts(sql, phoneNumber) {
  return sql
    .exec("DELETE FROM pending_texts WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray().length;
}

/** @param {SqlStorage} sql */
export function findNextTextAttempt(sql) {
  const [row] = sql.exec("SELECT MIN(due_at) AS next FROM pending_texts").toArray();
  return typeof row?.next === "number" ? row.next : null;
}

/**
 * @param {SqlStorage} sql
 * @param {number} now
 * @param {typeof fetch} fetcher
 * @param {import("./twilio-send.js").TwilioSender | null} sender
 * @param {string | null} owner
 * @param {(at: number) => Promise<void>} scheduleAlarmBy
 */
export async function sendPendingTexts(sql, now, fetcher, sender, owner, scheduleAlarmBy) {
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
    const phone = String(text.phone_number);
    const eligible =
      (text.owner_only !== 1 || phone === owner) && readTextingStatus(sql, phone) === "signed-up";
    const attempts = Number(text.attempts);
    const result =
      !eligible || attempts > MAX_ATTEMPTS
        ? "failed"
        : sender === null
          ? "retry"
          : await trySendText(fetcher, sender, phone, String(text.body));
    if (result !== "retry" || attempts >= MAX_ATTEMPTS) {
      sql.exec("DELETE FROM pending_texts WHERE id = ?", key);
    }
  }
}
