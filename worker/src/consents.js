/**
 * One person's agreement to get texts, kept as proof of opt-in.
 * @typedef {object} Consent
 * @property {string} phoneNumber In E.164 form, like +12125550123.
 * @property {number} consentedAt
 * @property {string} consentText The exact words the person agreed to.
 */

/**
 * Whether the service may answer a number's texts. "opted-out" means the person signed up, then
 * texted STOP.
 * @typedef {"signed-up" | "opted-out" | "not-signed-up"} TextingStatus
 */

/** @param {import("./attempts.js").SqlStorage} sql */
export function createConsentsTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sms_consents (phone_number TEXT NOT NULL, consented_at INTEGER NOT NULL, consent_text TEXT NOT NULL)",
  );
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sms_opt_outs (phone_number TEXT PRIMARY KEY, opted_out_at INTEGER NOT NULL)",
  );
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sms_introductions (phone_number TEXT PRIMARY KEY, introduced_at INTEGER NOT NULL)",
  );
}

/**
 * Makes the next reply to a number open with the brand name again, as after a fresh opt-in.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 */
function forgetIntroduction(sql, phoneNumber) {
  sql.exec("DELETE FROM sms_introductions WHERE phone_number = ?", phoneNumber);
}

/**
 * Whether this reply is the first since the number opted in, so it should name the brand. Marks
 * the number introduced as it answers, so only one reply per opt-in does.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @param {number} now
 */
export function claimIntroduction(sql, phoneNumber, now) {
  const added = sql
    .exec(
      "INSERT OR IGNORE INTO sms_introductions (phone_number, introduced_at) VALUES (?, ?) RETURNING 1",
      phoneNumber,
      now,
    )
    .toArray();
  return added.length > 0;
}

/**
 * Adds a consent and ends any opt-out, since signing up again is opting in again. Earlier consents
 * stay, so the record shows every time a number opted in.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {Consent} consent
 */
export function recordConsent(sql, { phoneNumber, consentedAt, consentText }) {
  sql.exec(
    "INSERT INTO sms_consents (phone_number, consented_at, consent_text) VALUES (?, ?, ?)",
    phoneNumber,
    consentedAt,
    consentText,
  );
  sql.exec("DELETE FROM sms_opt_outs WHERE phone_number = ?", phoneNumber);
  forgetIntroduction(sql, phoneNumber);
}

/**
 * Records a STOP from a number that signed up, which then gets no replies until it opts in again.
 * A number that never signed up gets no replies anyway, so it isn't kept.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @param {number} now
 */
export function recordOptOut(sql, phoneNumber, now) {
  sql.exec(
    "INSERT OR REPLACE INTO sms_opt_outs (phone_number, opted_out_at) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM sms_consents WHERE phone_number = ?)",
    phoneNumber,
    now,
    phoneNumber,
  );
  forgetIntroduction(sql, phoneNumber);
}

/**
 * Records a START. It ends an opt-out, but only a number that signed up on the web can opt in, so
 * a number that never did stays unanswered.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 */
export function recordOptIn(sql, phoneNumber) {
  sql.exec("DELETE FROM sms_opt_outs WHERE phone_number = ?", phoneNumber);
  forgetIntroduction(sql, phoneNumber);
}

/**
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @returns {TextingStatus}
 */
export function readTextingStatus(sql, phoneNumber) {
  const consents = sql
    .exec("SELECT 1 FROM sms_consents WHERE phone_number = ? LIMIT 1", phoneNumber)
    .toArray();
  if (consents.length === 0) return "not-signed-up";
  const optOuts = sql
    .exec("SELECT 1 FROM sms_opt_outs WHERE phone_number = ?", phoneNumber)
    .toArray();
  return optOuts.length === 0 ? "signed-up" : "opted-out";
}

/**
 * Deletes everything kept about a number: its consents, any opt-out, and whether it was greeted. With no consent left, the
 * number gets no replies. Returns how many records were deleted.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 */
export function forgetPhoneNumber(sql, phoneNumber) {
  const consents = sql
    .exec("DELETE FROM sms_consents WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray();
  const optOuts = sql
    .exec("DELETE FROM sms_opt_outs WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray();
  const introductions = sql
    .exec("DELETE FROM sms_introductions WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray();
  return consents.length + optOuts.length + introductions.length;
}
