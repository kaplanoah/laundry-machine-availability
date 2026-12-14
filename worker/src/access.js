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
 * A stand-in for the client's address, so the store never keeps the address itself. It's an HMAC
 * with the store's secret key: a plain hash of an IPv4 address could be reversed by trying all of
 * them.
 * @param {string} address
 * @param {string} key
 */
export async function hashClientAddress(address, key) {
  const encoder = new TextEncoder();
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const hash = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(address)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The part of a client's address that names one household or device. An IPv6 address keeps its
 * first 64 bits, since one connection is usually given a whole /64 to pick addresses from.
 * @param {string} address
 */
export function groupClientAddress(address) {
  if (!address.includes(":")) return address;
  const [head, tail = ""] = address.toLowerCase().split("::");
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = address.includes("::") && tail !== "" ? tail.split(":") : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  const groups = [...headGroups, ...Array(Math.max(missing, 0)).fill("0"), ...tailGroups];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/** The shortest access code the Worker accepts, so guessing within the rate limit is hopeless. */
export const MIN_ACCESS_CODE_LENGTH = 16;
