import test from "node:test";
import assert from "node:assert/strict";
import { FAILURE_WINDOW_MS } from "../worker/src/attempts.js";
import { escapeHtml } from "../worker/src/html.js";
import {
  SMS_CONSENT_TEXT,
  writeHomePage,
  writePrivacyPage,
  writeTermsPage,
} from "../worker/src/pages.js";
import { writeSetupPage, writeSignUpPage } from "../worker/src/sign-up-pages.js";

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

test("the consent text names the frequency, rates, STOP and HELP", () => {
  for (const words of [
    "I agree to receive text messages answering my questions",
    "up to a few per day",
    "Message and data rates may apply.",
    "Reply STOP to opt out, HELP for help.",
  ]) {
    assert.ok(SMS_CONSENT_TEXT.includes(words), words);
  }
});

test("the privacy page says Siri setup codes are kept only as a hash and deleted with the number", () => {
  const page = writePrivacyPage(SITE);
  assert.match(page, /<strong>A Siri setup code\.<\/strong>/);
  assert.match(page, /We keep only a one-way hash of it/);
  assert.match(page, /consent record and Siri setup code deleted/);
});

test('pages say "washing machine" and "available", never "washer" or "free"', () => {
  // The registered consent sentence's 'is free' and the example question "free now?" are the exceptions.
  const pages = [
    writeHomePage(SITE),
    writePrivacyPage(SITE),
    writeTermsPage(SITE),
    writeSignUpPage({ hasSiri: true }),
    writeSetupPage(
      { ...SITE, textingNumber: "+12125550199" },
      {
        confirmationSent: true,
        textedStopBefore: true,
        siri: { code: "ABCD-EFGH-JKMN-PQRS", shortcutUrl: "https://www.icloud.com/shortcuts/x" },
      },
    ),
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

test("pages escape what the owner typed", () => {
  const page = writeHomePage({ brandName: "<b>Alex</b>", contactEmail: "a@example.com" });
  assert.doesNotMatch(page, /<b>Alex<\/b>/);
  assert.equal(
    escapeHtml(`<a href="x">'&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
  );
});
