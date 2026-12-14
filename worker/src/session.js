/**
 * The washer page's sign-in: after the access code is typed once, a cookie lets the phone open
 * the page without it. The cookie holds an expiry and an HMAC of it keyed by the access code, so
 * it reveals nothing, can't be forged, and changing ACCESS_CODE signs every phone out.
 */

/** `__Host-` makes browsers insist on Secure, Path=/ and no Domain, so no other site can set it. */
export const SESSION_COOKIE = "__Host-session";

/** How long a phone stays signed in before the code is asked for again. */
export const SESSION_LASTS_MS = 180 * 24 * 60 * 60 * 1000;

/** Keeps these signatures apart from any other use of the access code. */
const SESSION_PURPOSE = "washer-page-session:";

/** @param {string} accessCode */
function importSessionKey(accessCode) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(accessCode),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** @param {Uint8Array} bytes */
function encodeBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** @param {string} text */
function decodeBase64Url(text) {
  try {
    const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
    return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * A session that lasts until `expiresAt`.
 * @param {string} accessCode
 * @param {number} expiresAt
 */
export async function signSession(accessCode, expiresAt) {
  const key = await importSessionKey(accessCode);
  const message = new TextEncoder().encode(SESSION_PURPOSE + expiresAt);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  return `${expiresAt}.${encodeBase64Url(signature)}`;
}

/**
 * Whether a cookie's session was signed with this access code and hasn't expired. The signature
 * is checked by crypto.subtle.verify, which takes the same time however close a forgery is.
 * @param {string | null} session
 * @param {string} accessCode
 * @param {number} now
 */
export async function isSessionValid(session, accessCode, now) {
  const match = /^(\d{1,15})\.([\w-]{43})$/.exec(session ?? "");
  if (match === null || Number(match[1]) <= now) return false;
  const signature = decodeBase64Url(match[2]);
  if (signature === null) return false;
  const key = await importSessionKey(accessCode);
  const message = new TextEncoder().encode(SESSION_PURPOSE + match[1]);
  return crypto.subtle.verify("HMAC", key, signature, message);
}

/**
 * The header that stores a session on the phone: unreadable by scripts, sent only over HTTPS and
 * only with requests from this site's own pages or a direct visit.
 * @param {string} session
 */
export function writeSessionCookie(session) {
  const maxAgeSeconds = SESSION_LASTS_MS / 1000;
  return `${SESSION_COOKIE}=${session}; Max-Age=${maxAgeSeconds}; Path=/; Secure; HttpOnly; SameSite=Lax`;
}
