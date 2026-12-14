import { openStore } from "./env.js";
import { checkCode } from "./gate.js";
import { answerPage } from "./html.js";
import { EMPTY_SIGN_UP, writeSignUpPage, writeSignedUpPage, writeSmsConsentText } from "./pages.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { readClientAddress, readForm } from "./request.js";
import { confirmSignUp } from "./sign-up-confirmation.js";
import { readTwilioSender } from "./twilio-send.js";

const SIGN_UP_TITLE = "Sign up for washer status texts";

/**
 * What each refused access check tells the person filling in the form, its status, and whether
 * the code they typed stays in the field. A wrong code is cleared so it can be typed fresh.
 * @type {Record<Exclude<import("./gate.js").AccessOutcome, "allowed">, { status: number, errors: import("./pages.js").SignUpErrors, keepsCode: boolean }>}
 */
const ACCESS_REFUSALS = {
  "not-set-up": {
    status: 503,
    errors: {
      form: "Sign-up isn't open yet: this service has no access code. Please try again later.",
    },
    keepsCode: true,
  },
  "held-off": {
    status: 429,
    errors: { code: "Too many wrong access codes. Please wait ten minutes and try again." },
    keepsCode: true,
  },
  "wrong-code": {
    status: 403,
    errors: { code: "That access code isn't right. Ask the person who runs this service for it." },
    keepsCode: false,
  },
};

/**
 * @param {FormData} form
 * @returns {import("./pages.js").SignUpValues}
 */
function readSignUpValues(form) {
  return {
    phoneNumber: String(form.get("phone") ?? ""),
    code: String(form.get("code") ?? ""),
    smsConsent: form.get("sms_consent") === "yes",
    policyConsent: form.get("policy_consent") === "yes",
  };
}

/**
 * Everything wrong with a submitted form at once, each with the field it's about, so the person
 * can fix them all together. The code is checked only once the rest is right.
 * @param {import("./pages.js").SignUpValues} values
 * @returns {import("./pages.js").SignUpErrors}
 */
export function findFormProblems(values) {
  /** @type {import("./pages.js").SignUpErrors} */
  const errors = {};
  if (normalizeUsPhoneNumber(values.phoneNumber) === null) {
    errors.phoneNumber = "Enter a 10-digit US mobile number, like 212-555-0123.";
  }
  if (values.code === "") errors.code = "Enter the household access code.";
  if (!values.smsConsent) errors.smsConsent = "To get texts, check this box.";
  if (!values.policyConsent) {
    errors.policyConsent = "Check this box to agree to the Privacy Policy and Terms & Conditions.";
  }
  return errors;
}

/**
 * Shows the sign-up form, or records the consent a submitted one gives.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {import("./pages.js").Site} site
 * @param {number} now
 * @param {typeof fetch} fetcher Sends the confirmation text.
 */
export async function answerSignUp(request, env, site, now, fetcher) {
  if (request.method === "GET") return answerPage(SIGN_UP_TITLE, writeSignUpPage(site));
  const form = await readForm(request);
  if (form === null) {
    const errors = { form: "The form didn't arrive. Reload this page and try again." };
    return answerPage(SIGN_UP_TITLE, writeSignUpPage(site, { values: EMPTY_SIGN_UP, errors }), 400);
  }
  const values = readSignUpValues(form);
  const errors = findFormProblems(values);
  if (Object.keys(errors).length > 0) {
    return answerPage(SIGN_UP_TITLE, writeSignUpPage(site, { values, errors }), 400);
  }
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ACCESS_CODE",
    code: values.code,
    expectedCode: env.ACCESS_CODE,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") {
    const refusal = ACCESS_REFUSALS[access];
    const shown = refusal.keepsCode ? values : { ...values, code: "" };
    const page = writeSignUpPage(site, { values: shown, errors: refusal.errors });
    return answerPage(SIGN_UP_TITLE, page, refusal.status);
  }
  const phoneNumber = /** @type {string} */ (normalizeUsPhoneNumber(values.phoneNumber));
  await store.recordConsent({
    phoneNumber,
    consentedAt: now,
    consentText: writeSmsConsentText(site),
  });
  const sender = readTwilioSender(env);
  const confirmed = await confirmSignUp({ store, sender, fetcher, site, phoneNumber, now });
  return answerPage("You're signed up", writeSignedUpPage(site, confirmed));
}
