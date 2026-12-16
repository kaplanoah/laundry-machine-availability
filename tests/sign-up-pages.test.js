import test from "node:test";
import assert from "node:assert/strict";
import {
  writeProgress,
  writeReadableNumber,
  writeSetupPage,
  writeSignUpPage,
} from "../worker/src/sign-up-pages.js";

const SITE = {
  brandName: "Alex Sample",
  contactEmail: "help@example.com",
  textingNumber: "+12125550199",
};
const SIRI = { code: "ABCD-EFGH-JKMN-PQRS", shortcutUrl: "https://www.icloud.com/shortcuts/abc" };
const SIGNED_UP = { confirmationSent: true, textedStopBefore: false, siri: SIRI };

test("the sign-up form has two separate unchecked boxes and links to both policies", () => {
  const page = writeSignUpPage();
  const boxes = page.match(/<input type="checkbox"[^>]*>/g) ?? [];
  assert.equal(boxes.length, 2);
  for (const box of boxes) {
    assert.doesNotMatch(box, /checked/);
    assert.match(box, /required/, "the browser points at an unchecked box before sending");
  }
  assert.match(page, /name="sms_consent"/);
  assert.match(page, /name="policy_consent"/);
  assert.match(
    page,
    /href="\/privacy" target="_blank">Privacy Policy<span class="visually-hidden"> \(opens in a new tab\)/,
  );
  assert.match(page, /href="\/terms" target="_blank">/);
  assert.match(page, /<label for="phone">Your phone number<\/label>/);
});

test("the consent box names neither policy, since the second box agrees to them", () => {
  const smsBox = writeSignUpPage().match(/id="sms-consent".*?<\/label>/s)?.[0] ?? "";
  assert.match(smsBox, /I agree to receive text messages answering my questions/);
  assert.doesNotMatch(smsBox, /Privacy|Terms/);
});

test("the form escapes what the visitor typed and the errors it shows", () => {
  const page = writeSignUpPage({
    values: { phoneNumber: '"><script>', smsConsent: true, policyConsent: false },
    errors: { form: "bad <script>", phoneNumber: "bad <script>", code: "bad <script>" },
  });
  assert.doesNotMatch(page, /<script/i);
});

test("a returned form keeps what was entered and shows each error by its field", () => {
  const page = writeSignUpPage({
    values: { phoneNumber: "212-555-0123", smsConsent: false, policyConsent: true },
    errors: { smsConsent: "Check the box to agree to texts." },
  });
  assert.match(page, /id="phone"[^>]*type="tel"[^>]*autocomplete="tel"[^>]*value="212-555-0123"/);
  assert.match(
    page,
    /id="password"[^>]*name="password"[^>]*type="password"[^>]*autocomplete="current-password"[^>]*value=""/,
  );
  assert.match(page, /class="error-summary" tabindex="-1" autofocus/);
  assert.match(page, /<h2 id="error-title">Fix these to connect<\/h2>/);
  assert.match(page, /href="#sms-consent">Check the box to agree to texts\.<\/a>/);
  assert.match(page, /<input [^>]*id="policy-consent"[^>]* checked/);
  assert.doesNotMatch(page, /<input [^>]*id="sms-consent"[^>]* checked/);
  assert.match(
    page,
    /<input [^>]*id="sms-consent"[^>]*aria-invalid="true" aria-describedby="sms-consent-error">/,
  );
  assert.equal(page.match(/aria-invalid/g)?.length, 1, "only the box that's wrong is marked");
  assert.ok(page.indexOf('sms-consent-error"') < page.indexOf('id="policy-consent"'));
});

test("the progress marks finished steps, the current one, and the Siri step", () => {
  const progress = writeProgress(["Connect", "Texts", "Siri"], 1);
  assert.match(progress, /<ol class="progress" aria-label="Setup steps">/);
  assert.match(
    progress,
    /<li class="done">.*data-tabler-icon="check".*Connect<span class="visually-hidden">, done<\/span>/,
  );
  assert.match(
    progress,
    /<li aria-current="step"><span class="step-mark" aria-hidden="true"><svg class="step-number"[^>]*><path d="[^"]+"\/><\/svg><\/span><span>Texts<\/span>/,
  );
  assert.match(
    progress,
    /<li data-siri-only=""><span class="step-mark" aria-hidden="true"><svg class="step-number"[^>]*>/,
  );
});

test("the access code is asked for as an existing password, with a hint that says so", () => {
  const page = writeSignUpPage();
  const field = page.match(/<input id="password"[^>]*>/)?.[0] ?? "";
  assert.match(field, /autocomplete="current-password"/);
  assert.match(field, /autocorrect="off"/);
  assert.match(field, /aria-describedby="password-hint"/);
  assert.match(
    page,
    /<p class="hint" id="password-hint">Use the code you were given, not a new password\.<\/p>/,
  );
  assert.doesNotMatch(page, /new-password/);
  assert.match(page, /<form id="sign-up-form" method="post" action="\/sms">/);
});

test("the error summary lists problems in the order of the fields", () => {
  const page = writeSignUpPage({
    errors: { phoneNumber: "Enter a phone number.", code: "Enter the code." },
  });
  assert.ok(page.indexOf('href="#password"') < page.indexOf('href="#phone"'));
});

test("a wrong access code is described by both its hint and its error", () => {
  const page = writeSignUpPage({ errors: { code: "Check the code." } });
  assert.match(
    page,
    /<input id="password"[^>]*aria-invalid="true" aria-describedby="password-hint password-error"/,
  );
});

test("sign-up shows the Siri step only when the Worker offers the shortcut", () => {
  assert.match(writeSignUpPage({ hasSiri: true }), /<span>Siri<\/span>/);
  assert.doesNotMatch(writeSignUpPage({ hasSiri: false }), /Siri/);
});

test("the texting step has a button that writes the first question to the texting number", () => {
  const page = writeSetupPage(SITE, SIGNED_UP);
  assert.match(page, /<h1 id="texts-title">Try texting<\/h1>/);
  assert.match(page, /A text confirming the sign-up is on its way\./);
  assert.match(
    page,
    /<a class="button" href="sms:\+12125550199\?&amp;body=free%20now%3F" data-next="">Text "free now\?"<svg[^>]*data-tabler-icon="external-link"/,
  );
  assert.match(page, /<button class="skip" type="button" data-next="">Skip to Siri<\/button>/);
});

test("without a texting number or a confirmation, the texting step still reads right", () => {
  const page = writeSetupPage(
    { ...SITE, textingNumber: null },
    { ...SIGNED_UP, confirmationSent: false, siri: null },
  );
  assert.doesNotMatch(page, /sms:|on its way|Siri/);
  assert.match(page, /Text any question to check the washing machine\./);
  assert.match(page, />Skip<\/button>/);
});

test("a number that texted STOP is told to send START before anything else", () => {
  const page = writeSetupPage(SITE, { ...SIGNED_UP, textedStopBefore: true });
  assert.match(page, /<h1 id="texts-title">Turn texts back on<\/h1>/);
  assert.match(page, /texted STOP before[^<]*send START to \(212\) 555-0199\./);
  assert.match(page, /href="sms:\+12125550199\?&amp;body=START" data-next="">Text START/);
  assert.doesNotMatch(page, /Try texting/);
  assert.match(page, /If texts are still off, send START to \(212\) 555-0199\./);
});

test("the Siri step shows the person's code and links to the shortcut", () => {
  const page = writeSetupPage(SITE, SIGNED_UP);
  assert.match(page, /<p class="code" id="siri-code">ABCD-EFGH-JKMN-PQRS<\/p>/);
  assert.match(
    page,
    /<a class="button" href="https:\/\/www\.icloud\.com\/shortcuts\/abc" data-copy="siri-code">Copy code and go to Shortcuts/,
  );
  assert.match(page, /id="copy-error" role="alert" hidden/);
});

test("the last screen leads with Siri and keeps the number for devices without it", () => {
  const page = writeSetupPage(SITE, SIGNED_UP);
  const done = page.slice(page.indexOf('id="done-title"'));
  assert.match(
    done,
    /<p class="tint" data-siri-only="">Ask things like: "Siri, is the washing machine available\?"<\/p>/,
  );
  assert.match(
    done,
    /<p data-no-siri-only="">To check washing machine availability, text \(212\) 555-0199\.<\/p>/,
  );
  const noSiri = writeSetupPage(SITE, { ...SIGNED_UP, siri: null });
  assert.doesNotMatch(noSiri, /Siri|data-no-siri-only/);
  assert.match(noSiri, /<p>To check washing machine availability, text \(212\) 555-0199\.<\/p>/);
});

test("writes the texting number the way people read it", () => {
  assert.equal(writeReadableNumber("+12125550199"), "(212) 555-0199");
});

test("pairs the access code with a hidden fixed username, and asks for it before the phone number", () => {
  const page = writeSignUpPage();
  const username = page.match(/<input [^>]*autocomplete="username"[^>]*>/)?.[0] ?? "";
  assert.match(username, /class="visually-hidden"/);
  assert.match(username, /tabindex="-1" aria-hidden="true" readonly/);
  assert.ok(page.indexOf('autocomplete="username"') < page.indexOf('id="password"'));
  assert.ok(page.indexOf('id="password"') < page.indexOf('autocomplete="tel"'));
  assert.equal(page.match(/autocomplete="username"/g)?.length, 1);
});
