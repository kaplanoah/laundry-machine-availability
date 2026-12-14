/**
 * One person's agreement to get texts, kept as proof of opt-in.
 * @typedef {object} Consent
 * @property {string} phoneNumber In E.164 form, like +12125550123.
 * @property {number} consentedAt
 * @property {string} consentText The exact words the person agreed to.
 */

/** @param {import("./attempts.js").SqlStorage} sql */
export function createConsentsTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sms_consents (phone_number TEXT NOT NULL, consented_at INTEGER NOT NULL, consent_text TEXT NOT NULL)",
  );
}

/**
 * Adds a consent. Earlier ones stay, so the record shows every time a number opted in.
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
}
