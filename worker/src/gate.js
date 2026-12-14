import { MIN_ACCESS_CODE_LENGTH, groupClientAddress, isAccessCodeCorrect } from "./access.js";
import { STORE_NAME } from "./env.js";

/** @typedef {"allowed" | "not-set-up" | "held-off" | "wrong-code"} AccessOutcome */

/**
 * Checks a code against the one expected, holding off a client that has sent too many wrong ones.
 * Every place that takes a code goes through here, so they share one limit.
 * @param {string | null} code
 * @param {string | undefined} expectedCode
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @returns {Promise<AccessOutcome>}
 */
export async function checkCode(code, expectedCode, request, env, now) {
  if (!expectedCode || expectedCode.length < MIN_ACCESS_CODE_LENGTH) return "not-set-up";
  const address = groupClientAddress(request.headers.get("CF-Connecting-IP") ?? "unknown");
  const store = env.STORE.getByName(STORE_NAME);
  const attemptId = await store.beginAttempt(address, now);
  if (attemptId === null) return "held-off";
  if (code !== null && (await isAccessCodeCorrect(code, expectedCode))) {
    await store.forgetAttempt(attemptId);
    return "allowed";
  }
  return "wrong-code";
}

/**
 * Checks the household's access code.
 * @param {string | null} code
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export function checkAccessCode(code, request, env, now) {
  return checkCode(code, env.ACCESS_CODE, request, env, now);
}
