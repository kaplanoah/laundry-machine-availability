import { escapeHtml } from "./html.js";

/**
 * Who runs this copy of the service, as its owner set it on the Worker.
 * @typedef {object} Site
 * @property {string} brandName
 * @property {string} contactEmail
 */

const SERVICE_NAME = "Laundry Machine Availability";

const RATES_NOTICE = "Message and data rates may apply.";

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
<p>${brand} runs ${SERVICE_NAME}, a small service that tells members of ${brand}'s household whether the shared washing machine in their building is free. A sensor on the machine reports whether it is running, and household members text to ask.</p>
<p>Texts are sent only in reply to texts you send. ${RATES_NOTICE} Reply STOP to opt out, HELP for help.</p>
<p><a href="/sms">Sign up for washer status texts</a></p>
<p>Questions: ${writeContactLink(site)}</p>`;
}

/** @param {Site} site */
export function writePrivacyPage(site) {
  const brand = escapeHtml(site.brandName);
  return `<h1>Privacy Policy</h1>
<p>${brand} runs ${SERVICE_NAME}, a small service that tells members of ${brand}'s household whether the shared washing machine in their building is free. This policy says what it collects and why.</p>

<h2>What we collect</h2>
<ul>
<li><strong>Your phone number</strong>, when you sign up for texts, with the time you signed up and the consent wording you agreed to. We keep it to know whom we may reply to and as a record of your opt-in.</li>
<li><strong>The texts you send us.</strong> We read each text only to reply to it with the washer's status. We do not keep its content after replying. Our texting provider, Twilio, keeps message records as described in its own privacy policy.</li>
<li><strong>Readings from the sensor on the washing machine:</strong> vibration, room light, loudness in 8 broad frequency bands, the sensor's guess at the washer's stage, and battery level. The sensor's microphone measures only how loud the room is: for each 30 seconds, each band's average, loudest moment and variation, and the frequency of the strongest tone. No audio is recorded, stored, or sent, so no conversations are ever captured.</li>
<li><strong>A one-way hash of your internet address</strong> for up to ten minutes after a wrong access code, to stop guessing. We never keep the address itself.</li>
</ul>

<h2>How we use it</h2>
<p>Only to answer your questions about the washing machine and to keep the service secure. We do not use your information for advertising.</p>

<h2>Texts</h2>
<p>${FREQUENCY_TEXT} We never send texts you didn't ask for. ${RATES_NOTICE} Reply STOP to opt out at any time, or HELP for help.</p>

<h2>Sharing</h2>
<p>We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes. We share your phone number and texts only with Twilio, to deliver messages, and with Cloudflare, which hosts the service.</p>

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
<li><strong>What the texts are:</strong> replies from ${brand} telling you whether the shared washing machine is free, when its current cycle started, and when it will likely finish.</li>
<li><strong>How often:</strong> ${FREQUENCY_TEXT} We never send texts you didn't ask for.</li>
<li><strong>Cost:</strong> ${RATES_NOTICE}</li>
<li><strong>Opting out:</strong> reply STOP at any time. You'll get one message confirming you're unsubscribed, and no more after that.</li>
<li><strong>Help:</strong> reply HELP, or email ${writeContactLink(site)}.</li>
<li>Carriers are not liable for delayed or undelivered messages.</li>
</ul>

<h2>The service</h2>
<p>The washer's status comes from a sensor and may sometimes be wrong or out of date. The service is provided as is, without any warranty.</p>

<h2>Contact</h2>
<p>${brand}, ${writeContactLink(site)}</p>`;
}

/**
 * @param {Site} site
 * @param {{ error?: string, phoneNumber?: string }} [state] What the last submission got wrong,
 *   and the number it held, so the person needn't type it again.
 */
export function writeSignUpPage(site, { error, phoneNumber = "" } = {}) {
  const brand = escapeHtml(site.brandName);
  const errorHtml = error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : "";
  return `<h1>Sign up for washer status texts</h1>
<p>${SERVICE_NAME} is run by ${brand} for members of their household. After you sign up, text any question, like "washer?", to get the washing machine's status. You'll need the household access code.</p>
${errorHtml}
<form method="post" action="/sms">
<label for="phone">Mobile phone number</label>
<input id="phone" name="phone" type="tel" autocomplete="tel" required value="${escapeHtml(phoneNumber)}">

<label for="code">Household access code</label>
<input id="code" name="code" type="password" autocomplete="off" required>

<label class="check"><input type="checkbox" name="sms_consent" value="yes"><span>${escapeHtml(writeSmsConsentText(site)).replace("Privacy Policy", '<a href="/privacy">Privacy Policy</a>').replace("Terms &amp; Conditions", '<a href="/terms">Terms &amp; Conditions</a>')}</span></label>

<label class="check"><input type="checkbox" name="policy_consent" value="yes"><span>I have read and agree to the <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms &amp; Conditions</a>.</span></label>

<button type="submit">Sign up</button>
</form>`;
}

/** @param {Site} site */
export function writeSignedUpPage(site) {
  return `<h1>You're signed up</h1>
<p>Text any question, like "washer?", to get the washing machine's status from ${escapeHtml(site.brandName)}. ${RATES_NOTICE} Reply STOP to opt out, HELP for help.</p>
<p>If you texted STOP to this number before, text START to it first. Until you do, the phone company's system blocks every reply to you.</p>`;
}
