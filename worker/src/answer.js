import { hashClientAddress, isAccessCodeCorrect, readAccessCode } from "./access.js";
import { FAILURE_WINDOW_MS, MAX_FAILED_ATTEMPTS } from "./attempts.js";

/**
 * @typedef {object} AttemptLog
 * @property {(client: string, now: number) => Promise<number> | number} countRecentFailures
 * @property {(client: string, now: number) => Promise<void> | void} recordFailure
 */

/**
 * @typedef {object} Env
 * @property {string} [ACCESS_CODE]
 * @property {{ getByName(name: string): AttemptLog }} STORE
 */

/** Every answer is about this moment, so nothing on the way may keep a copy. */
const NO_STORE = { "Cache-Control": "no-store" };

const STATUS_TEXT = "Washer: unknown. The sensor isn't reporting yet.";

/**
 * @param {string} text
 * @param {number} [status]
 * @param {Record<string, string>} [headers]
 */
function answerText(text, status = 200, headers = {}) {
  return new Response(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE, ...headers },
  });
}

/**
 * Checks the request's access code, holding off a client that has sent too many wrong ones.
 * Returns the answer that refuses the request, or null when it may go on.
 * @param {Request} request
 * @param {Env} env
 * @param {number} now
 */
async function refuseWithoutAccess(request, env, now) {
  if (!env.ACCESS_CODE) {
    return answerText("This Worker has no access code yet. See Setup in the README.", 503);
  }
  const client = await hashClientAddress(request.headers.get("CF-Connecting-IP") ?? "unknown");
  const attempts = env.STORE.getByName("access");
  if ((await attempts.countRecentFailures(client, now)) >= MAX_FAILED_ATTEMPTS) {
    return answerText("Too many wrong access codes. Try again in a few minutes.", 429, {
      "Retry-After": String(FAILURE_WINDOW_MS / 1000),
    });
  }
  const code = readAccessCode(request.headers.get("Authorization"));
  if (code !== null && (await isAccessCodeCorrect(code, env.ACCESS_CODE))) return null;
  await attempts.recordFailure(client, now);
  return answerText("Send the access code as an Authorization: Bearer header.", 401, {
    "WWW-Authenticate": "Bearer",
  });
}

/**
 * @param {Request} request
 * @param {Env} env
 * @param {number} now
 */
export async function answerRequest(request, env, now) {
  const { pathname } = new URL(request.url);
  if (pathname === "/health") return answerText("ok");
  if (pathname !== "/status") return answerText("Not found.", 404);
  if (request.method !== "GET") return answerText("Use GET.", 405, { Allow: "GET" });
  return (await refuseWithoutAccess(request, env, now)) ?? answerText(STATUS_TEXT);
}
