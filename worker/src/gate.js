import { MIN_ACCESS_CODE_LENGTH, isAccessCodeCorrect } from "./access.js";

/** @typedef {"allowed" | "not-set-up" | "held-off" | "wrong-code"} AccessOutcome */

/**
 * One try at a code, with everything the check needs handed in so tests can supply each part.
 * @typedef {object} CodeAttempt
 * @property {string | null} code What the client sent, or null when it sent none.
 * @property {string | undefined} expectedCode The secret the code must match.
 * @property {string} address The client's grouped address, from readClientAddress.
 * @property {Pick<import("./env.js").Store, "beginAttempt" | "forgetAttempt">} store
 * @property {number} now
 */

/**
 * Checks a code against the one expected, holding off a client that has sent too many wrong ones.
 * Every place that takes a code goes through here, so they share one limit.
 * @param {CodeAttempt} attempt
 * @returns {Promise<AccessOutcome>}
 */
export async function checkCode({ code, expectedCode, address, store, now }) {
  if (!expectedCode || expectedCode.length < MIN_ACCESS_CODE_LENGTH) return "not-set-up";
  const attemptId = await store.beginAttempt(address, now);
  if (attemptId === null) return "held-off";
  if (code !== null && (await isAccessCodeCorrect(code, expectedCode))) {
    await store.forgetAttempt(attemptId);
    return "allowed";
  }
  return "wrong-code";
}
