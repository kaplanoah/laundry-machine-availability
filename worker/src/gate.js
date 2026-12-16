import { MIN_ACCESS_CODE_LENGTH, isAccessCodeCorrect } from "./access.js";

/** @typedef {"allowed" | "not-set-up" | "held-off" | "no-code" | "wrong-code"} AccessOutcome */

/**
 * One try at a code, with everything the check needs handed in so tests can supply each part.
 * @typedef {object} CodeAttempt
 * @property {import("./attempts.js").CodeName} codeName Which secret the code is for, so each
 *   code's wrong tries are limited apart from the others'.
 * @property {string | null} code What the client sent, or null when it sent none.
 * @property {string | undefined} expectedCode The secret the code must match.
 * @property {string} address The client's grouped address, from readClientAddress.
 * @property {Pick<import("./env.js").Store, "beginAttempt" | "forgetAttempt">} store
 * @property {number} now
 * @property {(code: string) => Promise<boolean>} [isPersonalCode] Also accepts a code this says
 *   is someone's own, like a Siri setup code, counting wrong ones against the same limit.
 */

/**
 * Checks a code against the one expected, holding off a client that has sent too many wrong ones.
 * Every place that takes a code goes through here, so each code has one limit wherever it's used.
 * @param {CodeAttempt} attempt
 * @returns {Promise<AccessOutcome>}
 */
export async function checkCode({
  codeName,
  code,
  expectedCode,
  address,
  store,
  now,
  isPersonalCode,
}) {
  if (!expectedCode || expectedCode.length < MIN_ACCESS_CODE_LENGTH) return "not-set-up";
  const attemptId = await store.beginAttempt(codeName, address, now);
  if (attemptId === null) return "held-off";
  if (code === null) return "no-code";
  if ((await isAccessCodeCorrect(code, expectedCode)) || (await isPersonalCode?.(code))) {
    await store.forgetAttempt(attemptId);
    return "allowed";
  }
  return "wrong-code";
}
