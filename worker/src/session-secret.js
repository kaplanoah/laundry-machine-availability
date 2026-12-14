/**
 * A random key made once and kept only in the store. Session cookies are signed with a key
 * derived from it and the access code, so a copied cookie gives nothing to test code guesses
 * against offline, away from the wrong-code limits, while changing the code still signs every
 * phone out.
 */

/** 256 bits, the size of the HMAC-SHA-256 key it becomes. */
export const SESSION_SECRET_BYTES = 32;

/** @param {import("./attempts.js").SqlStorage} sql */
export function createSecretsTable(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
}

/** @param {Uint8Array} bytes */
function encodeHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** @param {string} hex */
function decodeHex(hex) {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

/**
 * The session secret, made from `createRandomBytes` the first time it's asked for.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {(length: number) => Uint8Array} createRandomBytes
 */
export function readSessionSecret(sql, createRandomBytes) {
  sql.exec(
    "INSERT OR IGNORE INTO secrets (name, value) VALUES ('session', ?)",
    encodeHex(createRandomBytes(SESSION_SECRET_BYTES)),
  );
  const [row] = sql.exec("SELECT value FROM secrets WHERE name = 'session'").toArray();
  return decodeHex(String(row.value));
}

/** @param {number} length */
export function createRandomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}
