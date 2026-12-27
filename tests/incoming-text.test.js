import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { recordConsent } from "../worker/src/consents.js";
import { replyToText } from "../worker/src/incoming-text.js";
import { createFakeClaude } from "./fake-claude.js";
import { createFakeStore, writeTestPhoneId } from "./fake-store.js";
import { signLikeTwilio } from "./twilio-sign.js";

const AUTH_TOKEN = "7".repeat(32);
const WEBHOOK_URL = "https://example.com/twilio";
const SIGNED_UP = "+12125550123";
const STRANGER = "+12125550188";
const NOW = 1_000_000;
const VOICE = { brandName: "Alex Sample", timeZone: "UTC", canSendTexts: true, phrase: null };
const NO_REPLY = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
const STATUS_REPLY =
  "<Message>Alex Sample&#39;s Washing Machine Availability: The sensor hasn&#39;t reported yet, so the washing machine&#39;s status is unknown. Check the machine directly or try again later. Reply STOP to opt out.</Message>";

function createSetup() {
  const store = createFakeStore();
  recordConsent(store.sql, {
    phoneId: writeTestPhoneId(SIGNED_UP),
    consentedAt: NOW - 1000,
    consentText: "I agree.",
  });
  const env = {
    ACCESS_CODE: "c".repeat(16),
    BRAND_NAME: "Alex Sample",
    CONTACT_EMAIL: "help@example.com",
    TWILIO_AUTH_TOKEN: AUTH_TOKEN,
    STORE: store.binding,
  };
  return { env, store };
}

/**
 * A text as Twilio's webhook delivers it, signed unless a signature is given.
 * @param {string} from
 * @param {string} body
 * @param {{ signature?: string, optOutType?: string }} [options]
 */
function createIncomingText(from, body, { signature, optOutType } = {}) {
  /** @type {[string, string][]} */
  const fields = [
    ["MessageSid", "SM" + "1".repeat(32)],
    ["From", from],
    ["To", "+12125550100"],
    ["Body", body],
  ];
  if (optOutType !== undefined) fields.push(["OptOutType", optOutType]);
  return new Request(WEBHOOK_URL, {
    method: "POST",
    headers: { "X-Twilio-Signature": signature ?? signLikeTwilio(WEBHOOK_URL, fields, AUTH_TOKEN) },
    body: new URLSearchParams(fields),
  });
}

/**
 * @param {Request} request
 * @param {import("../worker/src/env.js").Env} env
 */
async function readReply(request, env) {
  const response = await answerRequest(request, env, NOW);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type") ?? "", /text\/xml/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  return response.text();
}

test("replies with the washer's status to a number that signed up", async () => {
  const { env } = createSetup();
  const reply = await readReply(createIncomingText(SIGNED_UP, "washer?"), env);
  assert.ok(reply.includes(STATUS_REPLY), reply);
});

test("never replies to a number that didn't sign up, and keeps nothing about it", async () => {
  const { env, store } = createSetup();
  assert.equal(await readReply(createIncomingText(STRANGER, "washer?"), env), NO_REPLY);
  assert.equal(await readReply(createIncomingText(STRANGER, "STOP"), env), NO_REPLY);
  assert.deepEqual(store.sql.exec("SELECT * FROM sms_opt_outs").toArray(), []);
  assert.equal(await readReply(createIncomingText(STRANGER, "START"), env), NO_REPLY);
  assert.equal(await readReply(createIncomingText(STRANGER, "washer?"), env), NO_REPLY);
});

test("stops replying after STOP until START or a new sign-up", async () => {
  const { env, store } = createSetup();
  assert.equal(await readReply(createIncomingText(SIGNED_UP, "Stop"), env), NO_REPLY);
  assert.equal(await readReply(createIncomingText(SIGNED_UP, "washer?"), env), NO_REPLY);
  const [optOut] = store.sql.exec("SELECT opted_out_at FROM sms_opt_outs").toArray();
  assert.equal(optOut.opted_out_at, NOW);

  assert.equal(await readReply(createIncomingText(SIGNED_UP, "start"), env), NO_REPLY);
  assert.ok(
    (await readReply(createIncomingText(SIGNED_UP, "washer?"), env)).includes(STATUS_REPLY),
  );

  await readReply(createIncomingText(SIGNED_UP, "anything", { optOutType: "STOP" }), env);
  assert.equal(await readReply(createIncomingText(SIGNED_UP, "washer?"), env), NO_REPLY);
  recordConsent(store.sql, {
    phoneId: writeTestPhoneId(SIGNED_UP),
    consentedAt: NOW,
    consentText: "I agree.",
  });
  assert.ok(
    (await readReply(createIncomingText(SIGNED_UP, "washer?"), env)).includes(STATUS_REPLY),
  );
});

test("leaves HELP to Twilio's own reply", async () => {
  const { env } = createSetup();
  assert.equal(await readReply(createIncomingText(SIGNED_UP, "HELP"), env), NO_REPLY);
});

test("refuses a forged or unsigned text, and records nothing", async () => {
  const { env, store } = createSetup();
  const forged = createIncomingText(SIGNED_UP, "STOP", { signature: "forged" });
  const unsigned = createIncomingText(SIGNED_UP, "STOP");
  unsigned.headers.delete("X-Twilio-Signature");
  for (const request of [forged, unsigned]) {
    const response = await answerRequest(request, env, NOW);
    assert.equal(response.status, 403);
    assert.doesNotMatch(await response.text(), /Washer|washer/);
  }
  assert.deepEqual(store.sql.exec("SELECT * FROM sms_opt_outs").toArray(), []);
});

test("answers 400, not a crash, to a body that isn't a form", async () => {
  const { env } = createSetup();
  const request = new Request(WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Twilio-Signature": "forged" },
    body: JSON.stringify({ From: SIGNED_UP, Body: "washer?" }),
  });
  const response = await answerRequest(request, env, NOW);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /form/);
});

test("says how to set up a Worker without a Twilio auth token", async () => {
  const { env } = createSetup();
  const response = await answerRequest(
    createIncomingText(SIGNED_UP, "washer?"),
    { ...env, TWILIO_AUTH_TOKEN: undefined },
    NOW,
  );
  assert.equal(response.status, 503);
  assert.match(await response.text(), /TWILIO_AUTH_TOKEN/);
});

test("replyToText records STOP and START and replies only to signed-up numbers", async () => {
  const { store, sql } = createFakeStore();
  const phoneNumber = "+12125550123";
  assert.equal(
    await replyToText({ phoneNumber, body: "washer?", keyword: null }, store, VOICE, 1),
    null,
  );
  recordConsent(sql, {
    phoneId: writeTestPhoneId(phoneNumber),
    consentedAt: 1,
    consentText: "I agree.",
  });
  assert.match(
    String(await replyToText({ phoneNumber, body: "washer?", keyword: null }, store, VOICE, 2)),
    /^Alex Sample's Washing Machine Availability:/,
  );
  assert.equal(
    await replyToText({ phoneNumber, body: "washer?", keyword: "stop" }, store, VOICE, 3),
    null,
  );
  assert.equal(
    await replyToText({ phoneNumber, body: "washer?", keyword: null }, store, VOICE, 4),
    null,
  );
  assert.equal(
    await replyToText({ phoneNumber, body: "washer?", keyword: "start" }, store, VOICE, 5),
    null,
  );
  assert.equal(store.readTextingStatus(phoneNumber), "signed-up");
  assert.equal(
    await replyToText({ phoneNumber, body: "washer?", keyword: "help" }, store, VOICE, 6),
    null,
  );
});

test("only the first reply after each opt-in opens with the brand name and says how to opt out", async () => {
  const { store, sql } = createFakeStore();
  const phoneNumber = "+12125550123";
  /** @param {number} at */
  const ask = async (at) =>
    String(await replyToText({ phoneNumber, body: "washer?", keyword: null }, store, VOICE, at));
  recordConsent(sql, {
    phoneId: writeTestPhoneId(phoneNumber),
    consentedAt: 1,
    consentText: "I agree.",
  });
  assert.match(await ask(2), /^Alex Sample's Washing Machine Availability: The sensor/);
  assert.match(await ask(3), /^The sensor hasn't reported yet/);
  assert.doesNotMatch(await ask(3), /STOP/);
  assert.match(await ask(4), /^The sensor/);
  // STOP then START is a new opt-in, so the next reply names the brand again.
  await replyToText({ phoneNumber, body: "washer?", keyword: "stop" }, store, VOICE, 5);
  await replyToText({ phoneNumber, body: "washer?", keyword: "start" }, store, VOICE, 6);
  assert.match(await ask(7), /^Alex Sample's Washing Machine Availability:/);
  assert.match(await ask(8), /^The sensor/);
  // So is signing up again on the web.
  recordConsent(sql, {
    phoneId: writeTestPhoneId(phoneNumber),
    consentedAt: 9,
    consentText: "I agree.",
  });
  assert.match(await ask(10), /^Alex Sample's Washing Machine Availability:/);
});

test("a second text through the webhook gets the reply without the brand name", async () => {
  const { env } = createSetup();
  await readReply(createIncomingText(SIGNED_UP, "washer?"), env);
  const reply = await readReply(createIncomingText(SIGNED_UP, "washer?"), env);
  assert.ok(
    reply.includes(
      "<Message>The sensor hasn&#39;t reported yet, so the washing machine&#39;s status is unknown. Check the machine directly or try again later.</Message>",
    ),
    reply,
  );
});

test("lets Claude word the status around the brand opening, without sending the phone number", async () => {
  const { env } = createSetup();
  const phrased =
    "Right now the washing machine's status is unknown, because the sensor hasn't reported yet.";
  const claude = createFakeClaude(phrased);
  const response = await answerRequest(
    createIncomingText(SIGNED_UP, "is it done?"),
    { ...env, ANTHROPIC_API_KEY: "7".repeat(32) },
    NOW,
    claude.fetcher,
  );
  const reply = await response.text();
  assert.ok(
    reply.includes(
      `<Message>Alex Sample&#39;s Washing Machine Availability: Right now the washing machine&#39;s status is unknown`,
    ),
    reply,
  );
  const [request] = claude.requests;
  assert.match(request.body.messages[0].content, /<question>is it done\?<\/question>/);
  const sent = JSON.stringify(request.body);
  assert.doesNotMatch(sent, /555|0123|\+1/);
});
