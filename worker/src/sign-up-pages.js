import { escapeHtml } from "./html.js";
import { CONNECT_TITLE, FIRST_QUESTION, SMS_CONSENT_TEXT } from "./pages.js";
import { writeStepNumber } from "./step-numbers.js";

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

/**
 * What the steps after sign-up need to know.
 * @typedef {object} SetupState
 * @property {boolean} confirmationSent Whether a text confirming the sign-up just went out.
 * @property {boolean} textedStopBefore Whether the number had texted STOP, so the phone company
 *   blocks texts to it until it texts START.
 * @property {{ code: string, shortcutUrl: string } | null} siri The person's new Siri setup code
 *   and where to get the shortcut, or null when the Worker has no SHORTCUT_URL.
 */

/** @type {SignUpValues} */
export const EMPTY_SIGN_UP = { phoneNumber: "", code: "", smsConsent: false, policyConsent: false };

/** The title of the page that walks through texting and Siri after sign-up. */
export const SETUP_TITLE = "You're signed up";

/** The Siri step, so the setup script can drop it on devices without Siri. */
const SIRI_STEP = "Siri";

/** Tabler's outline icons, as published, so `tests/icons.test.js` can check them. */
const CHECK_ICON =
  '<svg class="step-icon" data-tabler-icon="check" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5l10 -10"/></svg>';
const EXTERNAL_LINK_ICON =
  '<svg class="action-icon" data-tabler-icon="external-link" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6"/><path d="M11 13l9 -9"/><path d="M15 4h5v5"/></svg>';

/**
 * A fixed, hidden username for the access code, so password managers save and fill the code under
 * it rather than under the phone number. Kept out of view and out of the tab order rather than
 * display: none, which AutoFill skips.
 */
const HOUSEHOLD_USERNAME =
  '<input class="visually-hidden" type="text" name="username" autocomplete="username" value="household" tabindex="-1" aria-hidden="true" readonly>';

/**
 * Says the code already exists. Password managers are told the same by
 * autocomplete="current-password", so they offer a saved code rather than a new one.
 */
const ACCESS_CODE_HINT = "Use the code you were given, not a new password.";

/** Said after a link that opens a new tab, for people who can't see that it did. */
const NEW_TAB_NOTE = '<span class="visually-hidden"> (opens in a new tab)</span>';

/**
 * The step dots at the top of each screen: finished steps get a check, and the current one is
 * marked for screen readers. `current` past the last step means every step is done.
 * @param {string[]} steps
 * @param {number} current
 */
export function writeProgress(steps, current) {
  const items = steps.map((name, index) => {
    const state =
      index < current ? ' class="done"' : index === current ? ' aria-current="step"' : "";
    const mark = index < current ? CHECK_ICON : writeStepNumber(index + 1);
    const done = index < current ? '<span class="visually-hidden">, done</span>' : "";
    const step = name === SIRI_STEP ? ' data-siri-only=""' : "";
    return `<li${state}${step}><span class="step-mark" aria-hidden="true">${mark}</span><span>${name}${done}</span></li>`;
  });
  return `<ol class="progress" aria-label="Setup steps">${items.join("")}</ol>`;
}

/** @param {boolean} hasSiri Whether the Worker offers the Siri shortcut. */
function listSteps(hasSiri) {
  return hasSiri ? ["Connect", "Texts", SIRI_STEP] : ["Connect", "Texts"];
}

/**
 * A field's error message, and the attributes that tie it and any hint to the field for screen
 * readers.
 * @param {string} id The field's id.
 * @param {string | undefined} error
 * @param {string} [hintId] The id of the field's hint, if it has one.
 */
function describeFieldError(id, error, hintId) {
  const described = [hintId, error === undefined ? undefined : `${id}-error`].filter(Boolean);
  const describedBy = described.length > 0 ? ` aria-describedby="${described.join(" ")}"` : "";
  if (error === undefined) return { attributes: describedBy, html: "" };
  return {
    attributes: ` aria-invalid="true"${describedBy}`,
    html: `<p class="error" id="${id}-error">${escapeHtml(error)}</p>`,
  };
}

const SIGN_UP_FIELDS = /** @type {const} */ ([
  ["code", "password"],
  ["phoneNumber", "phone"],
  ["smsConsent", "sms-consent"],
  ["policyConsent", "policy-consent"],
]);

/**
 * Every problem at the top of the form, each linking to its field. The browser focuses it when
 * the page loads, so a screen reader reads it first.
 * @param {SignUpErrors} errors
 */
function writeSignUpErrors(errors) {
  if (Object.keys(errors).length === 0) return "";
  const formError = errors.form ? `<p>${escapeHtml(errors.form)}</p>` : "";
  const fieldErrors = SIGN_UP_FIELDS.flatMap(([name, id]) => {
    const message = errors[name];
    return message ? [`<li><a href="#${id}">${escapeHtml(message)}</a></li>`] : [];
  });
  const links = fieldErrors.length > 0 ? `<ul>${fieldErrors.join("")}</ul>` : "";
  return `<section class="error-summary" tabindex="-1" autofocus aria-labelledby="error-title">
<h2 id="error-title">Fix these to connect</h2>
${formError}${links}
</section>`;
}

/** @param {boolean} checked */
const writeChecked = (checked) => (checked ? " checked" : "");

/**
 * The access code comes before the phone number. Every iPhone browser but Safari uses WebKit's own
 * AutoFill pairing, which takes a text field followed in tab order by a password field as a
 * login's username (computeAutofillElements in WebKit's AutofillElements.cpp), and then offers
 * passwords instead of phone numbers in it.
 * @param {{ values?: Omit<SignUpValues, "code">, errors?: SignUpErrors, hasSiri?: boolean }} [state]
 *   What the last submission held, what was wrong with it, and whether a Siri step follows.
 */
export function writeSignUpPage({ values = EMPTY_SIGN_UP, errors = {}, hasSiri = false } = {}) {
  const phone = describeFieldError("phone", errors.phoneNumber);
  const code = describeFieldError("password", errors.code, "password-hint");
  const smsConsent = describeFieldError("sms-consent", errors.smsConsent);
  const policyConsent = describeFieldError("policy-consent", errors.policyConsent);
  return `<section class="screen" aria-labelledby="sign-up-title">
${writeProgress(listSteps(hasSiri), 0)}
<h1 id="sign-up-title">${CONNECT_TITLE}</h1>
${writeSignUpErrors(errors)}
<form id="sign-up-form" method="post" action="/sms">
<div class="field">
${HOUSEHOLD_USERNAME}
<label for="password">Household access code</label>
<p class="hint" id="password-hint">${ACCESS_CODE_HINT}</p>
<input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required value=""${code.attributes}>
${code.html}
</div>
<div class="field">
<label for="phone">Your phone number</label>
<input id="phone" name="phone" type="tel" autocomplete="tel" required value="${escapeHtml(values.phoneNumber)}"${phone.attributes}>
${phone.html}
</div>
<label class="check"><input type="checkbox" id="sms-consent" name="sms_consent" value="yes" required${writeChecked(values.smsConsent)}${smsConsent.attributes}><span>${escapeHtml(SMS_CONSENT_TEXT)}</span></label>
${smsConsent.html}
<label class="check"><input type="checkbox" id="policy-consent" name="policy_consent" value="yes" required${writeChecked(values.policyConsent)}${policyConsent.attributes}><span>I have read and agree to the <a href="/privacy" target="_blank">Privacy Policy${NEW_TAB_NOTE}</a> and <a href="/terms" target="_blank">Terms &amp; Conditions${NEW_TAB_NOTE}</a>.</span></label>
${policyConsent.html}
<button class="button" type="submit">Connect</button>
</form>
</section>`;
}

/**
 * A text the person can send with one tap, which opens their messages app with it written.
 * `?&body=` is the form both iPhone and Android read.
 * @param {string} textingNumber As +1 and 10 digits.
 * @param {string} body
 * @param {string} label
 */
function writeTextButton(textingNumber, body, label) {
  const href = `sms:${textingNumber}?&body=${encodeURIComponent(body)}`;
  return `<a class="button" href="${escapeHtml(href)}" data-next="">${label}${EXTERNAL_LINK_ICON}</a>`;
}

/**
 * The phone number people text, written the way people read it, like (212) 555-0123.
 * @param {string} textingNumber As +1 and 10 digits.
 */
export function writeReadableNumber(textingNumber) {
  const digits = textingNumber.slice(-10);
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/**
 * The texting step: a first question to try, or, for a number that texted STOP, how to turn texts
 * back on, since the phone company blocks texts to it until it texts START.
 * @param {import("./pages.js").Site} site
 * @param {SetupState} state
 * @param {string[]} steps
 */
function writeTextingScreen(site, { confirmationSent, textedStopBefore, siri }, steps) {
  const skip = `<button class="skip" type="button" data-next="">${siri ? "Skip to Siri" : "Skip"}</button>`;
  const number = site.textingNumber;
  if (textedStopBefore) {
    const sendStart = number ? `send START to ${writeReadableNumber(number)}` : "text START";
    return `<section class="screen" data-screen="" aria-labelledby="texts-title">
${writeProgress(steps, 1)}
<h1 id="texts-title">Turn texts back on</h1>
<p>This number texted STOP before, so texts to it are turned off. To get texts, ${sendStart}.</p>
${number ? writeTextButton(number, "START", "Text START") : ""}
${skip}
</section>`;
  }
  const intro = confirmationSent
    ? "A text confirming the sign-up is on its way. Reply with any question to check the washing machine."
    : "Text any question to check the washing machine.";
  return `<section class="screen" data-screen="" aria-labelledby="texts-title">
${writeProgress(steps, 1)}
<h1 id="texts-title">Try texting</h1>
<p>${intro}</p>
${number ? writeTextButton(number, FIRST_QUESTION, `Text "${FIRST_QUESTION}"`) : ""}
${skip}
</section>`;
}

/**
 * The Siri step. The button copies the code before it opens the shortcut, where Shortcuts asks
 * for it; without the setup script it still opens the shortcut, and the code can be copied by hand.
 * @param {{ code: string, shortcutUrl: string }} siri
 * @param {string[]} steps
 */
function writeSiriScreen({ code, shortcutUrl }, steps) {
  return `<section class="screen" data-screen="" data-siri-only="" aria-labelledby="siri-title">
${writeProgress(steps, 2)}
<h1 id="siri-title">Add the Siri shortcut</h1>
<p>Siri shortcut setup will ask for this setup code. The button copies it, so just paste it when asked.</p>
<p class="code" id="siri-code">${escapeHtml(code)}</p>
<p class="error" id="copy-error" role="alert" hidden>Couldn't copy the code. Press and hold it to copy, then tap the button again.</p>
<a class="button" href="${escapeHtml(shortcutUrl)}" data-copy="siri-code">Copy code and go to Shortcuts${EXTERNAL_LINK_ICON}</a>
</section>`;
}

/**
 * @param {import("./pages.js").Site} site
 * @param {SetupState} state
 * @param {string[]} steps
 */
function writeDoneScreen(site, { textedStopBefore, siri }, steps) {
  const number = site.textingNumber ? writeReadableNumber(site.textingNumber) : null;
  const siriBox = siri
    ? `<p class="tint" data-siri-only="">Ask things like: "Siri, is the washing machine available?"</p>\n`
    : "";
  const texting = number
    ? `<p${siri ? ' data-no-siri-only=""' : ""}>To check washing machine availability, text ${number}.</p>\n`
    : "";
  const start =
    textedStopBefore && number ? `<p>If texts are still off, send START to ${number}.</p>\n` : "";
  return `<section class="screen" data-screen="" aria-labelledby="done-title">
${writeProgress(steps, steps.length)}
<h1 id="done-title">All set</h1>
${siriBox}${texting}${start}</section>`;
}

/**
 * The steps after sign-up, one screen each: texting, Siri when the Worker offers it, and done.
 * The setup script shows one at a time; without it they read top to bottom.
 * @param {import("./pages.js").Site} site
 * @param {SetupState} state
 */
export function writeSetupPage(site, state) {
  const steps = listSteps(state.siri !== null);
  const siri = state.siri ? `\n${writeSiriScreen(state.siri, steps)}` : "";
  return `${writeTextingScreen(site, state, steps)}${siri}
${writeDoneScreen(site, state, steps)}`;
}
