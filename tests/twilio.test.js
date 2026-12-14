import test from "node:test";
import assert from "node:assert/strict";
import { isTwilioSignatureValid, writeTwiml } from "../worker/src/twilio.js";
import { signLikeTwilio } from "./twilio-sign.js";

const AUTH_TOKEN = "7".repeat(32);
const URL_SIGNED = "https://example.com/twilio";

/** @type {[string, string][]} */
const FIELDS = [
  ["To", "+12125550100"],
  ["From", "+12125550123"],
  ["Body", "washer?"],
  ["MessageSid", "SM" + "1".repeat(32)],
];

test("accepts Twilio's signature, whatever order the fields came in", async () => {
  const signature = signLikeTwilio(URL_SIGNED, FIELDS, AUTH_TOKEN);
  assert.equal(await isTwilioSignatureValid(URL_SIGNED, FIELDS, signature, AUTH_TOKEN), true);
  const reversed = FIELDS.toReversed();
  assert.equal(await isTwilioSignatureValid(URL_SIGNED, reversed, signature, AUTH_TOKEN), true);
});

test("accepts a signature over the address with its default port written out", async () => {
  const signature = signLikeTwilio("https://example.com:443/twilio", FIELDS, AUTH_TOKEN);
  assert.equal(await isTwilioSignatureValid(URL_SIGNED, FIELDS, signature, AUTH_TOKEN), true);
  const otherPort = signLikeTwilio("https://example.com:8443/twilio", FIELDS, AUTH_TOKEN);
  assert.equal(await isTwilioSignatureValid(URL_SIGNED, FIELDS, otherPort, AUTH_TOKEN), false);
});

test("refuses a missing signature, another token's, a changed field, or another address", async () => {
  const signature = signLikeTwilio(URL_SIGNED, FIELDS, AUTH_TOKEN);
  const changed = FIELDS.map(([name, value]) => [name, name === "From" ? "+12125550199" : value]);
  assert.equal(await isTwilioSignatureValid(URL_SIGNED, FIELDS, null, AUTH_TOKEN), false);
  const otherToken = signLikeTwilio(URL_SIGNED, FIELDS, "8".repeat(32));
  assert.equal(await isTwilioSignatureValid(URL_SIGNED, FIELDS, otherToken, AUTH_TOKEN), false);
  assert.equal(
    await isTwilioSignatureValid(
      URL_SIGNED,
      /** @type {[string, string][]} */ (changed),
      signature,
      AUTH_TOKEN,
    ),
    false,
  );
  const otherAddress = "https://example.com/sms";
  assert.equal(await isTwilioSignatureValid(otherAddress, FIELDS, signature, AUTH_TOKEN), false);
});

test("writes TwiML with one escaped reply, or none", () => {
  assert.equal(
    writeTwiml("A & B <ok>"),
    '<?xml version="1.0" encoding="UTF-8"?><Response><Message>A &amp; B &lt;ok&gt;</Message></Response>',
  );
  assert.equal(writeTwiml(null), '<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
});
