const BEARER_PREFIX = "Bearer ";

/**
 * The access code from an `Authorization: Bearer <code>` header, or null without one. The code
 * travels in a header so it stays out of addresses, which logs and browser history keep.
 * @param {string | null} authorization
 */
export function readAccessCode(authorization) {
  if (!authorization?.startsWith(BEARER_PREFIX)) return null;
  const code = authorization.slice(BEARER_PREFIX.length).trim();
  return code === "" ? null : code;
}

/** @param {string} text */
async function hashText(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/**
 * Compares the codes' hashes in constant time, so how long a wrong guess takes says nothing about
 * how close it was.
 * @param {string} provided
 * @param {string} expected
 */
export async function isAccessCodeCorrect(provided, expected) {
  const [providedHash, expectedHash] = await Promise.all([hashText(provided), hashText(expected)]);
  let difference = 0;
  for (let index = 0; index < expectedHash.length; index += 1) {
    difference |= providedHash[index] ^ expectedHash[index];
  }
  return difference === 0;
}

/**
 * A stand-in for the client's IP address, so the store never keeps the address itself.
 * @param {string} address
 */
export async function hashClientAddress(address) {
  const hash = await hashText(address);
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
