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
export const FIRST_QUESTION = "free now?";

const SERVICE_NAME = "Laundry Machine Availability";

const RATES_NOTICE = "Message and data rates may apply.";

/** The one text the service sends without being asked a question, said wherever texts are described. */
const CONFIRMATION_NOTICE = "When you sign up, we also send one text confirming it.";

/** The home page's link to the sign-up page. */
const SIGN_UP_TITLE = "Sign up for washing machine availability texts";

/**
 * The sign-up page's title and heading. It says "connect" rather than "sign up" because iPhone
 * AutoFill takes a form worded as a sign-up for a new account and offers a new strong password for
 * the access code, which already exists.
 */
export const CONNECT_TITLE = "Connect your phone";

const FREQUENCY_TEXT =
  "Messages are sent only in reply to texts you send, usually one reply per text, up to a few per day.";

/**
 * The words a person agrees to when they check the SMS box. The sign-up page shows them and the
 * store keeps them with each consent, so the record holds exactly what was agreed to.
 */
export const SMS_CONSENT_TEXT = `I agree to receive text messages answering my questions about whether the washing machine is free. ${FREQUENCY_TEXT} ${RATES_NOTICE} Reply STOP to opt out, HELP for help.`;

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
<li><strong>A Siri setup code.</strong> Each sign-up gets its own code, which the Siri shortcut sends to ask about the washing machine. We keep only a one-way hash of it, with your phone number. Signing up again adds a new code and keeps up to five, so older copies of the shortcut keep working.</li>
<li><strong>The texts you send us.</strong> We read each text only to reply to it with the washing machine's status. We do not keep its content after replying. Our texting provider, Twilio, keeps message records as described in its own privacy policy. To word each reply so it fits the question, we send the text's words, without your phone number, to Anthropic, whose Claude model writes the wording. Anthropic handles them as described in its own policies.</li>
<li><strong>A request to be texted when the washing machine is done</strong>, if you send one: your phone number and when you asked, until that text goes out, you text STOP, or ${WATCH_EXPIRES_HOURS} hours pass. When a reply offers that text, we also note the offer for ${WATCH_OFFER_MINUTES} minutes, so that "ok" or "thanks" can answer it, and then delete it.</li>
<li><strong>Readings from the sensor on the washing machine.</strong> See "The sensor and its microphone" below.</li>
<li><strong>An irreversible one-way hash of your internet address, only if a wrong access code is entered.</strong> Your address itself is never stored. To stop people from guessing the access code, we keep a scrambled code, made with a secret key, that can't be turned back into your address. We delete it within an hour.</li>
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
<p>Reply STOP to stop all texts. To have your phone number, consent record and Siri setup code deleted, email ${writeContactLink(site)}.</p>

<h2>Contact</h2>
<p>${writeContactLink(site)}</p>`;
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
<p>${writeContactLink(site)}</p>`;
}
