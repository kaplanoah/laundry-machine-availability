import test from "node:test";
import assert from "node:assert/strict";
import { FAILURE_WINDOW_MS } from "../worker/src/attempts.js";
import { escapeHtml } from "../worker/src/html.js";
import {
  writeHomePage,
  writePrivacyPage,
  writeSignUpPage,
  writeSignedUpPage,
  writeSmsConsentText,
  writeTermsPage,
  writeTextLink,
} from "../worker/src/pages.js";

const SITE = { brandName: "Alex Sample", contactEmail: "help@example.com" };

// Twilio's campaign review looks for these words on the pages.
const NO_SHARING =
  "We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes.";

test("the privacy page has what the campaign review asks for", () => {
  const page = writePrivacyPage(SITE);
  assert.match(page, /<h1>Privacy Policy<\/h1>/);
  assert.ok(page.includes(NO_SHARING));
  assert.ok(page.includes("Message and data rates may apply."));
  assert.ok(page.includes("Alex Sample"));
  assert.match(page, /phone number/i);
  assert.match(page, /up to a few per day/);
});

test("the privacy page says what the microphone sends and that no audio leaves the sensor", () => {
  const page = writePrivacyPage(SITE);
  assert.match(page, /<h2>The sensor and its microphone<\/h2>/);
  assert.ok(page.includes("No audio is ever recorded, stored, or sent"));
  assert.ok(page.includes("8 broad pitch ranges"));
  assert.ok(page.includes("no speech or conversation can be recovered"));
  assert.ok(page.includes("We keep these readings for 90 days"));
});

test("the privacy page keeps its promise about internet addresses without describing the limits", () => {
  const page = writePrivacyPage(SITE);
  assert.ok(page.includes("An irreversible one-way hash of your internet address"));
  assert.ok(page.includes("Your address itself is never stored"));
  assert.ok(page.includes("can't be turned back into your address"));
  assert.ok(page.includes("To stop people from guessing the access code"));
  assert.ok(page.includes("delete it within an hour"));
  assert.ok(
    FAILURE_WINDOW_MS <= 60 * 60 * 1000,
    "addresses must be gone within the hour the page promises",
  );
  assert.doesNotMatch(page, /attempts|ten minutes|lock/i);
});

test("the privacy page mentions no cookie, since nothing signs in on the web", () => {
  assert.doesNotMatch(writePrivacyPage(SITE), /cookie/i);
});

test("the terms page has SMS terms with opt-out, help, rates and contact", () => {
  const page = writeTermsPage(SITE);
  assert.match(page, /<h1>Terms &amp; Conditions<\/h1>/);
  assert.match(page, /<h2>SMS Terms<\/h2>/);
  for (const words of [
    "reply STOP",
    "reply HELP",
    "Message and data rates may apply.",
    "help@example.com",
    "Alex Sample",
  ]) {
    assert.ok(page.includes(words), words);
  }
});

test("the consent text names the brand, frequency, rates, STOP and HELP", () => {
  const text = writeSmsConsentText(SITE);
  for (const words of [
    "Alex Sample",
    "up to a few per day",
    "Message and data rates may apply.",
    "Reply STOP to opt out, HELP for help.",
  ]) {
    assert.ok(text.includes(words), words);
  }
});

test("the sign-up form has two separate unchecked boxes and links to both policies", () => {
  const page = writeSignUpPage(SITE);
  const boxes = page.match(/<input type="checkbox"[^>]*>/g) ?? [];
  assert.equal(boxes.length, 2);
  for (const box of boxes) {
    assert.doesNotMatch(box, /checked/);
    assert.match(box, /required/, "the browser points at an unchecked box before sending");
  }
  assert.match(page, /name="sms_consent"/);
  assert.match(page, /name="policy_consent"/);
  assert.match(page, /href="\/privacy"/);
  assert.match(page, /href="\/terms"/);
});

test("pages escape what the owner and the visitor typed", () => {
  const page = writeSignUpPage(
    { brandName: "<b>Alex</b>", contactEmail: "a@example.com" },
    {
      values: {
        phoneNumber: '"><script>',
        smsConsent: true,
        policyConsent: false,
      },
      errors: { form: "bad <script>", phoneNumber: "bad <script>", code: "bad <script>" },
    },
  );
  assert.doesNotMatch(page, /<b>Alex<\/b>|<script>/);
  assert.equal(
    escapeHtml(`<a href="x">'&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
  );
});

test("a returned form keeps what was entered and shows each error by its field", () => {
  const page = writeSignUpPage(SITE, {
    values: {
      phoneNumber: "212-555-0123",
      smsConsent: false,
      policyConsent: true,
    },
    errors: { smsConsent: "To get texts, check this box." },
  });
  assert.match(page, /id="phone"[^>]*value="212-555-0123"/);
  assert.match(page, /id="phone"[^>]*type="tel"[^>]*autocomplete="tel"/);
  assert.match(
    page,
    /id="code"[^>]*type="password"[^>]*autocomplete="current-password"[^>]*value=""/,
  );
  assert.match(page, /class="error-summary" tabindex="-1" autofocus/);
  assert.match(page, /href="#sms-consent">To get texts, check this box\.<\/a>/);
  assert.match(page, /<input [^>]*id="policy-consent"[^>]* checked/);
  assert.doesNotMatch(page, /<input [^>]*id="sms-consent"[^>]* checked/);
  assert.match(
    page,
    /<input [^>]*id="sms-consent"[^>]*aria-invalid="true" aria-describedby="sms-consent-error">/,
  );
  assert.match(page, /<p class="error" id="sms-consent-error">To get texts, check this box.<\/p>/);
  assert.equal(page.match(/aria-invalid/g)?.length, 1, "only the box that's wrong is marked");
  // The error sits right after its box, before the next one.
  assert.ok(page.indexOf('sms-consent-error"') < page.indexOf('id="policy-consent"'));
});

test("the signed-up page has a button that writes the first question to the texting number", () => {
  assert.equal(writeTextLink("+12125550199"), "sms:+12125550199?&body=free%20now%3F");
  const page = writeSignedUpPage({ ...SITE, textingNumber: "+12125550199" });
  assert.match(
    page,
    /<a class="button" href="sms:\+12125550199\?&amp;body=free%20now%3F">Text "free now\?"<\/a>/,
  );
  assert.doesNotMatch(writeSignedUpPage(SITE), /sms:/, "no number set, no button");
  assert.doesNotMatch(writeSignedUpPage({ ...SITE, textingNumber: null }), /sms:/);
});

test("the signed-up page tells someone who texted STOP to text START first", () => {
  assert.match(writeSignedUpPage(SITE), /texted STOP[^<]*text START/);
});

test('pages say "washing machine" and "available", never "washer" or "free"', () => {
  // The registered consent sentence's 'is free' and the example question "free now?" are the exceptions.
  const pages = [
    writeHomePage(SITE),
    writePrivacyPage(SITE),
    writeTermsPage(SITE),
    writeSignUpPage({ ...SITE, textingNumber: "+12125550199" }),
    writeSignedUpPage({ ...SITE, textingNumber: "+12125550199" }, true),
  ];
  for (const page of pages) {
    const text = page
      .replaceAll("whether the washing machine is free.", "")
      .replaceAll("free now?", "")
      .replaceAll("free%20now", "");
    assert.doesNotMatch(text, /washer|\bfree\b/i);
  }
});

test("the privacy page says text words go to Anthropic without the phone number", () => {
  const page = writePrivacyPage(SITE);
  assert.match(page, /to Anthropic, whose Claude model writes the wording/);
  assert.match(page, /with Anthropic, only to word replies/);
});

test("the privacy page says how long an offer to text is kept", () => {
  assert.match(writePrivacyPage(SITE), /note the offer for 30 minutes/);
});

test("the privacy and terms pages' contact sections give only the email", () => {
  for (const page of [writePrivacyPage(SITE), writeTermsPage(SITE)]) {
    assert.match(
      page,
      /<h2>Contact<\/h2>\n<p><a href="mailto:help@example.com">help@example.com<\/a><\/p>/,
    );
  }
});
