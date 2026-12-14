import { escapeHtml } from "./html.js";
import { READINGS_KEPT_MS } from "./readings.js";
import { WATCH_EXPIRES_MS, WATCH_OFFER_MS } from "./watches.js";

/**
 * Who runs this copy of the service, as its owner set it on the Worker.
 * @typedef {object} Site
 * @property {string} brandName
 * @property {string} contactEmail
 * @property {string | null} [textingNumber] The number people text, as +1 and 10 digits, or null
 *   when the Worker has no TEXTING_NUMBER.
 */

/** How many days sensor readings are kept, as the privacy page states it. */
const READINGS_KEPT_DAYS = READINGS_KEPT_MS / (24 * 60 * 60 * 1000);

/** How long a request to be texted when the washing machine is done lasts, as the privacy page states it. */
const WATCH_EXPIRES_HOURS = WATCH_EXPIRES_MS / (60 * 60 * 1000);
const WATCH_OFFER_MINUTES = WATCH_OFFER_MS / (60 * 1000);

/** What the text button fills in, so a new sign-up can ask with one tap. */
const FIRST_QUESTION = "free now?";

/**
 * A link that opens the phone's messages app with the question written. `?&body=` is the form
 * both iPhone and Android read.
 * @param {string} textingNumber As +1 and 10 digits.
 */
export function writeTextLink(textingNumber) {
  return `sms:${textingNumber}?&body=${encodeURIComponent(FIRST_QUESTION)}`;
}

const SERVICE_NAME = "Laundry Machine Availability";

const RATES_NOTICE = "Message and data rates may apply.";

/** The one text the service sends without being asked a question, said wherever texts are described. */
const CONFIRMATION_NOTICE = "When you sign up, we also send one text confirming it.";

/** The sign-up page's title and heading, and the home page's link to it. */
export const SIGN_UP_TITLE = "Sign up for washing machine availability texts";

const FREQUENCY_TEXT =
  "Messages are sent only in reply to texts you send, usually one reply per text, up to a few per day.";

/**
 * The words a person agrees to when they check the SMS box. The sign-up page shows them and the
 * store keeps them with each consent, so the record holds exactly what was agreed to.
 * @param {Site} site
 */
export function writeSmsConsentText(site) {
  return `I agree to receive text messages from ${site.brandName} (${SERVICE_NAME}) answering my questions about whether the washing machine is free. ${FREQUENCY_TEXT} ${RATES_NOTICE} Reply STOP to opt out, HELP for help. See the Privacy Policy and Terms & Conditions.`;
}

/** @param {Site} site */
function writeContactLink(site) {
  const email = escapeHtml(site.contactEmail);
  return `<a href="mailto:${email}">${email}</a>`;
}

/** @param {Site} site */
export function writeHomePage(site) {
  const brand = escapeHtml(site.brandName);
  return `<h1>${SERVICE_NAME}</h1>
<p>${brand} runs ${SERVICE_NAME}, a small service that tells members of ${brand}'s household whether the shared washing machine in their building is available. A sensor on the machine reports whether it is running, and household members text to ask.</p>
<p>Texts are sent only in reply to texts you send. ${CONFIRMATION_NOTICE} ${RATES_NOTICE} Reply STOP to opt out, HELP for help.</p>
<p><a href="/sms">${SIGN_UP_TITLE}</a></p>
<p>Questions: ${writeContactLink(site)}</p>`;
}

/** @param {Site} site */
export function writePrivacyPage(site) {
  const brand = escapeHtml(site.brandName);
  return `<h1>Privacy Policy</h1>
<p>${brand} runs ${SERVICE_NAME}, a small service that tells members of ${brand}'s household whether the shared washing machine in their building is available. This policy says what it collects and why.</p>

<h2>What we collect</h2>
<ul>
<li><strong>Your phone number</strong>, when you sign up for texts, with the time you signed up and the consent wording you agreed to. We keep it to know whom we may reply to and as a record of your opt-in.</li>
<li><strong>The texts you send us.</strong> We read each text only to reply to it with the washing machine's status. We do not keep its content after replying. Our texting provider, Twilio, keeps message records as described in its own privacy policy. To word each reply so it fits the question, we send the text's words, without your phone number, to Anthropic, whose Claude model writes the wording. Anthropic handles them as described in its own policies.</li>
<li><strong>A request to be texted when the washing machine is done</strong>, if you send one: your phone number and when you asked, until that text goes out, you text STOP, or ${WATCH_EXPIRES_HOURS} hours pass. When a reply offers that text, we also note the offer for ${WATCH_OFFER_MINUTES} minutes, so that "ok" or "thanks" can answer it, and then delete it.</li>
<li><strong>Readings from the sensor on the washing machine.</strong> See "The sensor and its microphone" below.</li>
<li><strong>A one-way hash of your internet address, only if a wrong access code is entered.</strong> Your address itself is never stored. To stop people from guessing the access code, we keep only a hash of it: a scrambled code, made with a secret key, that can't be turned back into the address. We delete it within an hour.</li>
</ul>

<h2>The sensor and its microphone</h2>
<p>A small sensor on the back of the washing machine tells whether it is running. It measures vibration, room light, and sound. Its microphone is there only so the sensor can tell the machine's sounds apart. The sensor works through the sound itself, a fraction of a second at a time, and then discards it. No audio is ever recorded, stored, or sent, not even briefly.</p>
<p>Every 30 seconds, the sensor sends only a few summary numbers: how loud the room was in 8 broad pitch ranges (the average, the loudest moment, and how much it varied), the pitch of the strongest tone, its guess at what the machine is doing (idle, filling with water, tumbling, or spinning), vibration, room light, and its battery level. These numbers can't be turned back into sound, so no speech or conversation can be recovered from them.</p>
<p>We keep these readings for ${READINGS_KEPT_DAYS} days, to improve how the service tells when the washing machine is running, and then delete them.</p>

<h2>How we use it</h2>
<p>Only to answer your questions about the washing machine and to keep the service secure. We do not use your information for advertising.</p>

<h2>Texts</h2>
<p>${FREQUENCY_TEXT} ${CONFIRMATION_NOTICE} We never send texts you didn't ask for. ${RATES_NOTICE} Reply STOP to opt out at any time, or HELP for help.</p>

<h2>Sharing</h2>
<p>We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes. We share your phone number and texts only with Twilio, to deliver messages, and with Cloudflare, which hosts the service. We share the words of your texts, without your phone number, with Anthropic, only to word replies.</p>

<h2>Deleting your information</h2>
<p>Reply STOP to stop all texts. To have your phone number and consent record deleted, email ${writeContactLink(site)}.</p>

<h2>Contact</h2>
<p>${brand}, ${writeContactLink(site)}</p>`;
}

/** @param {Site} site */
export function writeTermsPage(site) {
  const brand = escapeHtml(site.brandName);
  return `<h1>Terms &amp; Conditions</h1>
<p>These terms cover ${SERVICE_NAME}, run by ${brand}. By signing up for texts, you agree to them and to the <a href="/privacy">Privacy Policy</a>.</p>

<h2>SMS Terms</h2>
<ul>
<li><strong>What the texts are:</strong> replies from ${brand} telling you whether the shared washing machine is available, when its current cycle started, and when it will likely finish.</li>
<li><strong>How often:</strong> ${FREQUENCY_TEXT} ${CONFIRMATION_NOTICE} We never send texts you didn't ask for.</li>
<li><strong>Cost:</strong> ${RATES_NOTICE}</li>
<li><strong>Opting out:</strong> reply STOP at any time. You'll get one message confirming you're unsubscribed, and no more after that.</li>
<li><strong>Help:</strong> reply HELP, or email ${writeContactLink(site)}.</li>
<li>Carriers are not liable for delayed or undelivered messages.</li>
</ul>

<h2>The service</h2>
<p>The washing machine's status comes from a sensor and may sometimes be wrong or out of date. The service is provided as is, without any warranty.</p>

<h2>Contact</h2>
<p>${brand}, ${writeContactLink(site)}</p>`;
}

/**
 * What a person entered on the sign-up form, kept when the form comes back so nothing they did
 * right has to be done again.
 * @typedef {object} SignUpValues
 * @property {string} phoneNumber
 * @property {string} code Used to check access and never displayed in the returned form.
 * @property {boolean} smsConsent
 * @property {boolean} policyConsent
 */

/**
 * What's wrong with a submitted form, each next to the field it's about. `form` is for a problem
 * with the whole form.
 * @typedef {Partial<Record<"form" | "phoneNumber" | "code" | "smsConsent" | "policyConsent", string>>} SignUpErrors
 */

/** @type {SignUpValues} */
export const EMPTY_SIGN_UP = { phoneNumber: "", code: "", smsConsent: false, policyConsent: false };

/**
 * A field's error message, and the attributes that tie it to the field for screen readers.
 * @param {string} id The field's id.
 * @param {string | undefined} error
 */
function describeFieldError(id, error) {
  if (error === undefined) return { attributes: "", html: "" };
  return {
    attributes: ` aria-invalid="true" aria-describedby="${id}-error"`,
    html: `<p class="error" id="${id}-error">${escapeHtml(error)}</p>`,
  };
}

const SIGN_UP_FIELDS = /** @type {const} */ ([
  ["phoneNumber", "phone"],
  ["code", "code"],
  ["smsConsent", "sms-consent"],
  ["policyConsent", "policy-consent"],
]);

/** @param {SignUpErrors} errors */
function writeSignUpErrors(errors) {
  if (Object.keys(errors).length === 0) return "";
  const formError = errors.form ? `<p>${escapeHtml(errors.form)}</p>` : "";
  const fieldErrors = SIGN_UP_FIELDS.flatMap(([name, id]) => {
    const message = errors[name];
    return message ? [`<li><a href="#${id}">${escapeHtml(message)}</a></li>`] : [];
  });
  const links = fieldErrors.length > 0 ? `<ul>${fieldErrors.join("")}</ul>` : "";
  return `<section class="error-summary" tabindex="-1" autofocus aria-labelledby="error-title">
<h2 id="error-title">Check your sign-up</h2>
${formError}${links}
</section>`;
}

/** @param {boolean} checked */
const writeChecked = (checked) => (checked ? " checked" : "");

/**
 * @param {Site} site
 * @param {{ values?: Omit<SignUpValues, "code">, errors?: SignUpErrors }} [state] What the last submission held
 *   and what was wrong with it.
 */
export function writeSignUpPage(site, { values = EMPTY_SIGN_UP, errors = {} } = {}) {
  const brand = escapeHtml(site.brandName);
  const phone = describeFieldError("phone", errors.phoneNumber);
  const code = describeFieldError("code", errors.code);
  const smsConsent = describeFieldError("sms-consent", errors.smsConsent);
  const policyConsent = describeFieldError("policy-consent", errors.policyConsent);
  const smsConsentText = escapeHtml(writeSmsConsentText(site))
    .replace("Privacy Policy", '<a href="/privacy">Privacy Policy</a>')
    .replace("Terms &amp; Conditions", '<a href="/terms">Terms &amp; Conditions</a>');
  return `<h1>${SIGN_UP_TITLE}</h1>
<p>${SERVICE_NAME} is run by ${brand} for members of their household. After you sign up, text any question, like "${FIRST_QUESTION}", to get the washing machine's status. You'll need the household access code.</p>
${writeSignUpErrors(errors)}
<form method="post" action="/sms">
<label for="phone">Mobile phone number</label>
<input id="phone" name="phone" type="tel" autocomplete="tel" required value="${escapeHtml(values.phoneNumber)}"${phone.attributes}>
${phone.html}
<label for="code">Household access code</label>
<input id="code" name="code" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" required value=""${code.attributes}>
${code.html}
<label class="check"><input type="checkbox" id="sms-consent" name="sms_consent" value="yes" required${writeChecked(values.smsConsent)}${smsConsent.attributes}><span>${smsConsentText}</span></label>
${smsConsent.html}
<label class="check"><input type="checkbox" id="policy-consent" name="policy_consent" value="yes" required${writeChecked(values.policyConsent)}${policyConsent.attributes}><span>I have read and agree to the <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms &amp; Conditions</a>.</span></label>
${policyConsent.html}
<button type="submit">Sign up</button>
</form>`;
}

/**
 * @param {Site} site
 * @param {boolean} [confirmationSent] Whether a text confirming the sign-up just went out.
 */
export function writeSignedUpPage(site, confirmationSent = false) {
  const confirmation = confirmationSent
    ? "<p>We just texted you to confirm. Reply to that text any time to ask about the washing machine.</p>\n"
    : "";
  const button = site.textingNumber
    ? `<p><a class="button" href="${escapeHtml(writeTextLink(site.textingNumber))}">Text "${FIRST_QUESTION}"</a></p>\n`
    : "";
  return `<h1>You're signed up</h1>
${confirmation}${button}
<p>Text any question, like "${FIRST_QUESTION}", to get the washing machine's status from ${escapeHtml(site.brandName)}. ${RATES_NOTICE} Reply STOP to opt out, HELP for help.</p>
<p>If you texted STOP to this number before, text START to it first. Until you do, the phone company's system blocks every reply to you.</p>`;
}
