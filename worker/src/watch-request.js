import { readAccessCode } from "./access.js";
import { openStore } from "./env.js";
import { checkCode } from "./gate.js";
import { WASHER_SENSOR_ID } from "./machines.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { readClientAddress, readForm } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";
import { ACCESS_CODE_KIND } from "./status.js";
import { WATCH_NOTES } from "./status-text.js";
import { readTwilioSender } from "./twilio-send.js";
import { canWatch } from "./watches.js";

/** @typedef {"started" | "not-signed-up" | "not-in-use" | "cannot-text"} WatchRequestOutcome */

/**
 * What to do when the Siri Shortcut asks for a text when the cycle is done. Only a number that
 * signed up for texts gets one, and only while a cycle runs.
 * @param {{ isSignedUp: boolean, status: import("./machine-status.js").MachineStatus, canSendTexts: boolean }} request
 * @returns {WatchRequestOutcome}
 */
export function decideWatchRequest({ isSignedUp, status, canSendTexts }) {
  if (!canSendTexts) return "cannot-text";
  if (!isSignedUp) return "not-signed-up";
  if (!canWatch(status)) return "not-in-use";
  return "started";
}

/** What Siri says for each outcome. Like the texts, these use no personal pronouns. */
export const WATCH_REQUEST_REPLIES = {
  started: WATCH_NOTES.started,
  "not-signed-up": "That phone number isn't signed up for texts. Sign up on the website first.",
  "not-in-use": "The washing machine isn't in use, so there's nothing to wait for.",
  "cannot-text":
    "Texts can't be sent yet. The Twilio API key isn't set up; see Texting in the README.",
};

/**
 * Answers the Siri Shortcut's request for a text when the cycle is done: a form POST with the
 * household access code as a Bearer header and the phone number to text in `phone`.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerWatchRequest(request, env, now) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ACCESS_CODE",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ACCESS_CODE,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") return answerCodeRefusal(access, ACCESS_CODE_KIND);
  const form = await readForm(request);
  const phoneNumber = normalizeUsPhoneNumber(String(form?.get("phone") ?? ""));
  if (phoneNumber === null) {
    return answerText(
      "Send the phone number to text as a form field named phone, like 212-555-0123.",
      400,
    );
  }
  const outcome = decideWatchRequest({
    isSignedUp: (await store.readTextingStatus(phoneNumber)) === "signed-up",
    status: await store.readMachineStatus(WASHER_SENSOR_ID, now),
    canSendTexts: readTwilioSender(env) !== null,
  });
  if (outcome === "started") await store.recordWatch(phoneNumber, WASHER_SENSOR_ID, now);
  return answerText(WATCH_REQUEST_REPLIES[outcome]);
}
