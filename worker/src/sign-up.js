import { openStore, readShortcutUrl } from "./env.js";
import { checkCode } from "./gate.js";
import { answerPage } from "./html.js";
import { SIGN_UP_TITLE, SMS_CONSENT_TEXT } from "./pages.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { ACCESS_REFUSALS, MISSING_ACCESS_CODE } from "./page-refusals.js";
import { readClientAddress, readForm } from "./request.js";
import { EMPTY_SIGN_UP, SETUP_TITLE, writeSetupPage, writeSignUpPage } from "./sign-up-pages.js";
import { confirmSignUp } from "./sign-up-confirmation.js";
import { issueSiriCode } from "./siri-codes.js";
import { readTwilioSender } from "./twilio-send.js";

/**
 * @param {FormData} form
 * @returns {import("./sign-up-pages.js").SignUpValues}
 */
function readSignUpValues(form) {
  return {
    phoneNumber: String(form.get("phone") ?? ""),
    // Named "password", not "code", so phones offer saved passwords here rather than texted codes.
    code: String(form.get("password") ?? ""),
    smsConsent: form.get("sms_consent") === "yes",
    policyConsent: form.get("policy_consent") === "yes",
  };
}

/**
 * Everything wrong with a submitted form at once, each with the field it's about, so the person
 * can fix them all together. The code is checked only once the rest is right.
 * @param {import("./sign-up-pages.js").SignUpValues} values
 * @returns {import("./sign-up-pages.js").SignUpErrors}
 */
export function findFormProblems(values) {
  /** @type {import("./sign-up-pages.js").SignUpErrors} */
  const errors = {};
  if (normalizeUsPhoneNumber(values.phoneNumber) === null) {
    errors.phoneNumber = "Enter a 10-digit phone number.";
  }
  if (values.code === "") errors.code = MISSING_ACCESS_CODE;
  if (!values.smsConsent) errors.smsConsent = "Check the box to agree to texts.";
  if (!values.policyConsent) {
    errors.policyConsent = "Check the box to agree to the Privacy Policy and Terms.";
  }
  return errors;
}

/**
 * Shows the sign-up form, or records the consent a submitted one gives and shows the steps that
 * follow: trying a text, and adding the Siri shortcut with the person's own setup code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {import("./pages.js").Site} site
 * @param {number} now
 * @param {typeof fetch} fetcher Sends the confirmation text.
 */
export async function answerSignUp(request, env, site, now, fetcher) {
  const shortcutUrl = readShortcutUrl(env);
  const hasSiri = shortcutUrl !== null;
  if (request.method === "GET") return answerPage(SIGN_UP_TITLE, writeSignUpPage({ hasSiri }));
  const form = await readForm(request);
  if (form === null) {
    const errors = { form: "The form didn't arrive. Reload this page and try again." };
    const page = writeSignUpPage({ values: EMPTY_SIGN_UP, errors, hasSiri });
    return answerPage(SIGN_UP_TITLE, page, 400);
  }
  const values = readSignUpValues(form);
  const errors = findFormProblems(values);
  if (Object.keys(errors).length > 0) {
    return answerPage(SIGN_UP_TITLE, writeSignUpPage({ values, errors, hasSiri }), 400);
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
    const page = writeSignUpPage({ values, errors: refusal.errors, hasSiri });
    return answerPage(SIGN_UP_TITLE, page, refusal.status);
  }
  const phoneNumber = /** @type {string} */ (normalizeUsPhoneNumber(values.phoneNumber));
  // Read before the consent is recorded, which clears an opt-out on the Worker's side only: the
  // phone company keeps blocking texts until the number texts START.
  const textedStopBefore = (await store.readTextingStatus(phoneNumber)) === "opted-out";
  await store.recordConsent({ phoneNumber, consentedAt: now, consentText: SMS_CONSENT_TEXT });
  const sender = readTwilioSender(env);
  const confirmationSent = await confirmSignUp({ store, sender, fetcher, site, phoneNumber, now });
  const siri = shortcutUrl
    ? { code: await issueSiriCode(store, phoneNumber, now), shortcutUrl }
    : null;
  return answerPage(
    SETUP_TITLE,
    writeSetupPage(site, { confirmationSent, textedStopBefore, siri }),
  );
}
