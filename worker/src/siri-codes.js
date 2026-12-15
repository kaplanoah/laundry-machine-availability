/**
 * Siri setup codes: one per signed-up number, pasted into the Siri shortcut so it can ask for the
 * status without the household's access code. The store keeps only a hash of each, so a code
 * shows once, on the page right after sign-up, and signing up again replaces it.
 */

/** Crockford's base 32: no I, L, O or U, so a code reads back without mix-ups. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 16 characters of 5 bits each is 80 random bits, far past guessing within the rate limit. */
const CODE_LENGTH = 16;

/** Characters per group, so the code is easy to read: XXXX-XXXX-XXXX-XXXX. */
const GROUP_LENGTH = 4;

/**
 * A new code, written from random bytes. 256 is a multiple of 32, so each byte picks a character
 * with no bias.
 * @param {Uint8Array} randomBytes At least CODE_LENGTH of them.
 */
export function writeSiriCode(randomBytes) {
  const characters = Array.from(randomBytes.slice(0, CODE_LENGTH), (byte) => ALPHABET[byte % 32]);
  const groups = [];
  for (let start = 0; start < CODE_LENGTH; start += GROUP_LENGTH) {
    groups.push(characters.slice(start, start + GROUP_LENGTH).join(""));
  }
  return groups.join("-");
}

/** A new code from the platform's secure random source. */
function createSiriCode() {
  return writeSiriCode(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)));
}

/**
 * The code's characters alone, in capitals, or null when the text isn't a Siri code. Dashes and
 * spaces are dropped, since a pasted code may lose or gain them.
 * @param {string} text
 */
export function normalizeSiriCode(text) {
  const characters = text.toUpperCase().replace(/[\s-]/g, "");
  if (characters.length !== CODE_LENGTH) return null;
  return [...characters].every((character) => ALPHABET.includes(character)) ? characters : null;
}

/**
 * The hash the store keeps in place of a code. A code is random enough that a plain SHA-256
 * can't be reversed by trying them all.
 * @param {string} normalizedCode From normalizeSiriCode.
 */
export async function hashSiriCode(normalizedCode) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizedCode));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** @param {import("./attempts.js").SqlStorage} sql */
export function createSiriCodesTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS siri_codes (phone_number TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)",
  );
}

/**
 * Keeps a number's new code, replacing any it had, so an older copy of the shortcut stops working.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 * @param {string} codeHash From hashSiriCode.
 * @param {number} now
 */
export function saveSiriCode(sql, phoneNumber, codeHash, now) {
  sql.exec(
    "INSERT INTO siri_codes (phone_number, code_hash, created_at) VALUES (?, ?, ?) ON CONFLICT (phone_number) DO UPDATE SET code_hash = excluded.code_hash, created_at = excluded.created_at",
    phoneNumber,
    codeHash,
    now,
  );
}

/**
 * Whether a code with this hash belongs to someone who signed up.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} codeHash
 */
export function isSiriCodeSaved(sql, codeHash) {
  return sql.exec("SELECT 1 FROM siri_codes WHERE code_hash = ?", codeHash).toArray().length > 0;
}

/**
 * Deletes a number's code. Returns how many were deleted.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} phoneNumber
 */
export function forgetSiriCode(sql, phoneNumber) {
  return sql
    .exec("DELETE FROM siri_codes WHERE phone_number = ? RETURNING 1", phoneNumber)
    .toArray().length;
}

/**
 * Makes a number a new code and keeps its hash, replacing any older one. Returns the code, which
 * is shown once and kept nowhere.
 * @param {Pick<import("./env.js").Store, "saveSiriCode">} store
 * @param {string} phoneNumber
 * @param {number} now
 */
export async function issueSiriCode(store, phoneNumber, now) {
  const code = createSiriCode();
  await store.saveSiriCode(
    phoneNumber,
    await hashSiriCode(/** @type {string} */ (normalizeSiriCode(code))),
    now,
  );
  return code;
}

/**
 * Whether a code is a Siri setup code someone was given.
 * @param {Pick<import("./env.js").Store, "isSiriCodeSaved">} store
 * @param {string} code
 */
export async function isSiriCodeKnown(store, code) {
  const normalized = normalizeSiriCode(code);
  return normalized !== null && (await store.isSiriCodeSaved(await hashSiriCode(normalized)));
}
