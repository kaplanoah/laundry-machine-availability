import { STORE_NAME } from "./env.js";
import { readForm } from "./form.js";
import { checkAccessCode } from "./gate.js";
import { answerPage } from "./html.js";
import { writeSignUpPage, writeSignedUpPage, writeSmsConsentText } from "./pages.js";
import { normalizeUsPhoneNumber } from "./phone.js";

const SIGN_UP_TITLE = "Sign up for washer status texts";

/** What each refused access check tells the person filling in the form. */
const ACCESS_ERRORS = {
  "not-set-up": "Sign-up isn't open yet: this service has no access code. Please try again later.",
  "held-off": "Too many wrong access codes. Please wait ten minutes and try again.",
  "wrong-code": "That access code isn't right. Ask the person who runs this service for it.",
};

/**
 * Checks a submitted form in the order a person would fix it. Returns what's wrong, or null.
 * @param {FormData} form
 */
function findFormProblem(form) {
  if (normalizeUsPhoneNumber(String(form.get("phone") ?? "")) === null) {
    return "Enter a 10-digit US mobile number, like 212-555-0123.";
  }
  if (form.get("sms_consent") !== "yes") {
    return "To get texts, check the box agreeing to receive them.";
  }
  if (form.get("policy_consent") !== "yes") {
    return "Check the box agreeing to the Privacy Policy and Terms & Conditions.";
  }
  return null;
}

/**
 * Shows the sign-up form, or records the consent a submitted one gives.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {import("./pages.js").Site} site
 * @param {number} now
 */
export async function answerSignUp(request, env, site, now) {
  if (request.method === "GET") return answerPage(SIGN_UP_TITLE, writeSignUpPage(site));
  const form = await readForm(request);
  if (form === null) {
    const error = "The form didn't arrive. Reload this page and try again.";
    return answerPage(SIGN_UP_TITLE, writeSignUpPage(site, { error, phoneNumber: "" }), 400);
  }
  const phoneNumber = String(form.get("phone") ?? "");
  const problem = findFormProblem(form);
  if (problem !== null) {
    return answerPage(SIGN_UP_TITLE, writeSignUpPage(site, { error: problem, phoneNumber }), 400);
  }
  const access = await checkAccessCode(String(form.get("code") ?? ""), request, env, now);
  if (access !== "allowed") {
    const status = access === "held-off" ? 429 : access === "not-set-up" ? 503 : 403;
    const error = ACCESS_ERRORS[access];
    return answerPage(SIGN_UP_TITLE, writeSignUpPage(site, { error, phoneNumber }), status);
  }
  await env.STORE.getByName(STORE_NAME).recordConsent({
    phoneNumber: /** @type {string} */ (normalizeUsPhoneNumber(phoneNumber)),
    consentedAt: now,
    consentText: writeSmsConsentText(site),
  });
  return answerPage("You're signed up", writeSignedUpPage(site));
}
