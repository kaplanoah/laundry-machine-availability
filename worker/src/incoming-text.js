import { STORE_NAME } from "./env.js";
import { readForm } from "./form.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { findKeyword, writeStatusReply } from "./texting.js";
import { isTwilioSignatureValid, writeTwiml } from "./twilio.js";

/**
 * @param {string} body
 * @param {number} [status]
 * @param {string} [contentType]
 */
function answerTwilio(body, status = 200, contentType = "text/xml; charset=utf-8") {
  return new Response(body, {
    status,
    headers: { "Content-Type": contentType, "Cache-Control": "no-store" },
  });
}

/**
 * Answers Twilio's webhook for a text to the service's number. Only a number that signed up, and
 * hasn't texted STOP since, gets a reply, and only to a text it sent.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {import("./pages.js").Site} site
 * @param {number} now
 */
export async function answerIncomingText(request, env, site, now) {
  if (!env.TWILIO_AUTH_TOKEN) {
    return answerTwilio(
      "This Worker has no TWILIO_AUTH_TOKEN yet. See Texting in the README.",
      503,
      "text/plain; charset=utf-8",
    );
  }
  const form = await readForm(request);
  if (form === null) {
    return answerTwilio(
      "Send Twilio's webhook as a form (application/x-www-form-urlencoded) POST.",
      400,
      "text/plain; charset=utf-8",
    );
  }
  /** @type {[string, string][]} */
  const fields = [];
  for (const [name, value] of form) if (typeof value === "string") fields.push([name, value]);
  const signature = request.headers.get("X-Twilio-Signature");
  if (!(await isTwilioSignatureValid(request.url, fields, signature, env.TWILIO_AUTH_TOKEN))) {
    return answerTwilio(
      "This request isn't signed by Twilio with this Worker's TWILIO_AUTH_TOKEN.",
      403,
      "text/plain; charset=utf-8",
    );
  }
  const phoneNumber = normalizeUsPhoneNumber(String(form.get("From") ?? ""));
  if (phoneNumber === null) return answerTwilio(writeTwiml(null));
  const store = env.STORE.getByName(STORE_NAME);
  const optOutType = form.get("OptOutType");
  const keyword = findKeyword(
    String(form.get("Body") ?? ""),
    typeof optOutType === "string" ? optOutType : null,
  );
  if (keyword === "stop") await store.recordOptOut(phoneNumber, now);
  if (keyword === "start") await store.recordOptIn(phoneNumber);
  // Twilio answers its own keywords, so the Worker adds nothing to them.
  if (keyword !== null) return answerTwilio(writeTwiml(null));
  if ((await store.readTextingStatus(phoneNumber)) !== "signed-up") {
    return answerTwilio(writeTwiml(null));
  }
  return answerTwilio(writeTwiml(writeStatusReply(site.brandName)));
}
