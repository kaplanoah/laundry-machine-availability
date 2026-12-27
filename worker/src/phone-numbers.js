/**
 * Keeps phone numbers unreadable in the store. Every table holds a number's id, a keyed hash that
 * is the same each time, so a number can be looked up. The number itself is kept once, encrypted,
 * in the phone_numbers table. The other tables' phone_number columns hold ids. The key is a Worker secret, so a copy of the store opens nothing.
 */
import { createHmac, hkdfSync } from "node:crypto";
import { decryptText, encryptText } from "./encryption.js";

/** @typedef {import("./attempts.js").SqlStorage} SqlStorage */

/**
 * @typedef {object} PhoneKeys
 * @property {Uint8Array} id Makes a number's id.
 * @property {Uint8Array} encryption Encrypts the number.
 */

const MIN_SECRET_LENGTH = 32;

/** Every table with a phone_number column. */
const PHONE_TABLES = [
  "sms_consents",
  "sms_opt_outs",
  "sms_introductions",
  "sms_confirmations",
  "sms_watches",
  "sms_watch_offers",
  "siri_setup_codes",
  "pending_texts",
];

/** Starts every id. A real number starts with a plus sign, so the two can't be confused. */
const ID_MARK = "p1.";

/**
 * Derives a separate key for each use from the Worker's secret (HKDF, RFC 5869).
 * @param {string} secret PHONE_NUMBER_KEY.
 * @returns {PhoneKeys}
 */
export function derivePhoneKeys(secret) {
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`PHONE_NUMBER_KEY must have at least ${MIN_SECRET_LENGTH} characters.`);
  }
  /** @param {string} use */
  const derive = (use) => new Uint8Array(hkdfSync("sha256", secret, "", use, 32));
  return { id: derive("phone number id"), encryption: derive("phone number encryption") };
}

/** @param {SqlStorage} sql */
export function createPhoneNumbersTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS phone_numbers (id TEXT PRIMARY KEY, encrypted_number TEXT NOT NULL)",
  );
}

/**
 * @param {PhoneKeys} keys
 * @param {string} phoneNumber In E.164 form.
 */
export function writePhoneId(keys, phoneNumber) {
  return ID_MARK + createHmac("sha256", keys.id).update(phoneNumber).digest("base64url");
}

/** @param {string} id */
const describePlace = (id) => ["phone_numbers", "encrypted_number", id];

/**
 * Keeps a number, encrypted, unless it is kept already. Returns its id.
 * @param {SqlStorage} sql
 * @param {PhoneKeys} keys
 * @param {string} phoneNumber In E.164 form.
 */
export function savePhoneNumber(sql, keys, phoneNumber) {
  const id = writePhoneId(keys, phoneNumber);
  sql.exec(
    "INSERT OR IGNORE INTO phone_numbers (id, encrypted_number) VALUES (?, ?)",
    id,
    encryptText(phoneNumber, keys.encryption, describePlace(id)),
  );
  return id;
}

/**
 * The number with this id, or null if it isn't kept or was encrypted with another key.
 * @param {SqlStorage} sql
 * @param {PhoneKeys} keys
 * @param {string} id
 */
export function readPhoneNumber(sql, keys, id) {
  const [row] = sql.exec("SELECT encrypted_number FROM phone_numbers WHERE id = ?", id).toArray();
  if (row === undefined) return null;
  return decryptText(String(row.encrypted_number), keys.encryption, describePlace(id));
}

/**
 * Encrypts every number an earlier version stored readable, and puts its id in its place. Run it
 * in a transaction. It changes nothing once all are encrypted.
 * @param {SqlStorage} sql
 * @param {PhoneKeys} keys
 */
export function encryptPhoneNumbers(sql, keys) {
  // One table at a time, because a Durable Object refuses a UNION of this many.
  for (const table of PHONE_TABLES) {
    const readable = sql
      .exec(`SELECT DISTINCT phone_number FROM ${table} WHERE phone_number LIKE '+%'`)
      .toArray();
    for (const row of readable) {
      const phoneNumber = String(row.phone_number);
      sql.exec(
        `UPDATE OR REPLACE ${table} SET phone_number = ? WHERE phone_number = ?`,
        savePhoneNumber(sql, keys, phoneNumber),
        phoneNumber,
      );
    }
  }
}
