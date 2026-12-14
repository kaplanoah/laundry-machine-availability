import { openStore, readTimeZone } from "./env.js";
import { WASHER_SENSOR_ID } from "./machines.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { readForm } from "./request.js";
import { answerText, answerTwiml } from "./responses.js";
import { readPhraser } from "./claude-phrasing.js";
import { phraseStatus } from "./phrase-status.js";
import { writeStatusReply } from "./status-text.js";
import { findKeyword } from "./texting.js";
import { isTwilioSignatureValid, writeTwiml } from "./twilio.js";
import { readTwilioSender } from "./twilio-send.js";
import { canWatch, readWatchAnswer } from "./watches.js";

/**
 * A form's text fields, the ones Twilio signs.
 * @param {FormData} form
 * @returns {[string, string][]}
 */
function listTextFields(form) {
  /** @type {[string, string][]} */
  const fields = [];
  for (const [name, value] of form) if (typeof value === "string") fields.push([name, value]);
  return fields;
}

/**
 * A text from a number, as the webhook's form gives it.
 * @typedef {object} IncomingText
 * @property {string} phoneNumber In E.164 form.
 * @property {string} body
 * @property {"stop" | "start" | "help" | null} keyword
 */

/**
 * Whether a reply offers to text when the washer is done, says it will, or says nothing of it.
 * Only a running washer can be watched, and only when the Worker can send texts.
 * @param {import("./machine-status.js").MachineStatus} status
 * @param {boolean} isRequest Whether the text asked to be told.
 * @param {boolean} canSendTexts
 * @returns {"offer" | "started" | null}
 */
export function decideWatch(status, isRequest, canSendTexts) {
  if (!canSendTexts || !canWatch(status)) return null;
  return isRequest ? "started" : "offer";
}

/**
 * Records a STOP or START, and works out the reply to a text, or null for none. Twilio answers its
 * own keywords, and only a number that signed up and hasn't texted STOP since gets a reply.
 * @param {IncomingText} text
 * @param {Pick<import("./env.js").Store, "recordOptOut" | "recordOptIn" | "readTextingStatus" | "claimIntroduction" | "readMachineStatus" | "recordWatch" | "recordWatchOffer" | "claimWatchOffer">} store
 * @param {{ brandName: string, timeZone: string, canSendTexts: boolean, phrase: import("./claude-phrasing.js").Phraser | null }} voice
 *   Who replies, in which time zone, whether the Worker can text first, as a watch needs, and
 *   who words the status, or null for the fixed wording.
 * @param {number} now
 * @returns {Promise<string | null>}
 */
export async function replyToText({ phoneNumber, body, keyword }, store, voice, now) {
  if (keyword === "stop") await store.recordOptOut(phoneNumber, now);
  if (keyword === "start") await store.recordOptIn(phoneNumber);
  if (keyword !== null) return null;
  if ((await store.readTextingStatus(phoneNumber)) !== "signed-up") return null;
  const status = await store.readMachineStatus(WASHER_SENSOR_ID, now);
  const answer = readWatchAnswer(body);
  const isRequest =
    answer === "request" ||
    (answer === "acknowledgement" && (await store.claimWatchOffer(phoneNumber, now)));
  const watch = decideWatch(status, isRequest, voice.canSendTexts);
  if (watch === "started") await store.recordWatch(phoneNumber, WASHER_SENSOR_ID, now);
  if (watch === "offer") await store.recordWatchOffer(phoneNumber, now);
  const isFirstReply = await store.claimIntroduction(phoneNumber, now);
  const brandName = isFirstReply ? voice.brandName : null;
  const statusSentence = await phraseStatus(status, body, { ...voice, now });
  return writeStatusReply(brandName, statusSentence, watch);
}

/**
 * Answers Twilio's webhook for a text to the service's number, once it's sure Twilio sent it.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {import("./pages.js").Site} site
 * @param {number} now
 * @param {typeof fetch} fetcher Reaches Twilio and the Claude API; tests pass a fake.
 */
export async function answerIncomingText(request, env, site, now, fetcher) {
  if (!env.TWILIO_AUTH_TOKEN) {
    return answerText("This Worker has no TWILIO_AUTH_TOKEN yet. See Texting in the README.", 503);
  }
  const form = await readForm(request);
  if (form === null) {
    return answerText(
      "Send Twilio's webhook as a form (application/x-www-form-urlencoded) POST.",
      400,
    );
  }
  const signature = request.headers.get("X-Twilio-Signature");
  if (
    !(await isTwilioSignatureValid(
      request.url,
      listTextFields(form),
      signature,
      env.TWILIO_AUTH_TOKEN,
    ))
  ) {
    return answerText(
      "This request isn't signed by Twilio with this Worker's TWILIO_AUTH_TOKEN.",
      403,
    );
  }
  const phoneNumber = normalizeUsPhoneNumber(String(form.get("From") ?? ""));
  if (phoneNumber === null) return answerTwiml(writeTwiml(null));
  const optOutType = form.get("OptOutType");
  const body = String(form.get("Body") ?? "");
  const keyword = findKeyword(body, typeof optOutType === "string" ? optOutType : null);
  const voice = {
    brandName: site.brandName,
    timeZone: readTimeZone(env),
    canSendTexts: readTwilioSender(env) !== null,
    phrase: readPhraser(env, fetcher),
  };
  const reply = await replyToText({ phoneNumber, body, keyword }, openStore(env), voice, now);
  return answerTwiml(writeTwiml(reply));
}
