import { groupClientAddress } from "./access.js";

/**
 * A request's form fields, or null when its body isn't a form. Anyone can post anything, so a body
 * that can't be read is the sender's mistake, not the Worker's.
 * @param {Request} request
 */
export async function readForm(request) {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

/**
 * The client's address as Cloudflare saw it, grouped so one household counts as one client.
 * @param {Request} request
 */
export function readClientAddress(request) {
  return groupClientAddress(request.headers.get("CF-Connecting-IP") ?? "unknown");
}

/**
 * One cookie's value from a request, or null when it didn't send that cookie.
 * @param {Request} request
 * @param {string} name
 */
export function readCookie(request, name) {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator !== -1 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}
