import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "../worker/src/html.js";
import {
  writePrivacyPage,
  writeSignUpPage,
  writeSignedUpPage,
  writeSmsConsentText,
  writeTermsPage,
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
  for (const box of boxes) assert.doesNotMatch(box, /checked/);
  assert.match(page, /name="sms_consent"/);
  assert.match(page, /name="policy_consent"/);
  assert.match(page, /href="\/privacy"/);
  assert.match(page, /href="\/terms"/);
});

test("pages escape what the owner and the visitor typed", () => {
  const page = writeSignUpPage(
    { brandName: "<b>Alex</b>", contactEmail: "a@example.com" },
    { error: "bad <script>", phoneNumber: '"><script>' },
  );
  assert.doesNotMatch(page, /<b>Alex<\/b>|<script>/);
  assert.equal(
    escapeHtml(`<a href="x">'&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
  );
});

test("the signed-up page tells someone who texted STOP to text START first", () => {
  assert.match(writeSignedUpPage(SITE), /texted STOP[^<]*text START/);
});
