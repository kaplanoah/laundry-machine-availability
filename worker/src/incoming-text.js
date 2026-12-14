import { openStore } from "./env.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { readForm } from "./request.js";
import { answerText, answerTwiml } from "./responses.js";
import { findKeyword, writeStatusReply } from "./texting.js";
import { isTwilioSignatureValid, writeTwiml } from "./twilio.js";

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
 * @property {"stop" | "start" | "help" | null} keyword
 */

/**
 * Records a STOP or START, and works out the reply to a text, or null for none. Twilio answers its
 * own keywords, and only a number that signed up and hasn't texted STOP since gets a reply.
 * @param {IncomingText} text
 * @param {Pick<import("./env.js").Store, "recordOptOut" | "recordOptIn" | "readTextingStatus">} store
 * @param {string} brandName
 * @param {number} now
 * @returns {Promise<string | null>}
 */
export async function replyToText({ phoneNumber, keyword }, store, brandName, now) {
  if (keyword === "stop") await store.recordOptOut(phoneNumber, now);
  if (keyword === "start") await store.recordOptIn(phoneNumber);
  if (keyword !== null) return null;
  if ((await store.readTextingStatus(phoneNumber)) !== "signed-up") return null;
  return writeStatusReply(brandName);
}

/**
 * Answers Twilio's webhook for a text to the service's number, once it's sure Twilio sent it.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {import("./pages.js").Site} site
 * @param {number} now
 */
export async function answerIncomingText(request, env, site, now) {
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
  const keyword = findKeyword(
    String(form.get("Body") ?? ""),
    typeof optOutType === "string" ? optOutType : null,
  );
  const reply = await replyToText({ phoneNumber, keyword }, openStore(env), site.brandName, now);
  return answerTwiml(writeTwiml(reply));
}
