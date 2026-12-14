import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTextRequest,
  readTwilioSender,
  sendText,
  trySendText,
} from "../worker/src/twilio-send.js";
import { TWILIO_SENDER_ENV, createFakeFetch } from "./twilio-sender.js";

const SENDER = /** @type {import("../worker/src/twilio-send.js").TwilioSender} */ (
  readTwilioSender(/** @type {any} */ (TWILIO_SENDER_ENV))
);

test("reads the sender only when every setting is there and well formed", () => {
  assert.deepEqual(SENDER, {
    accountSid: TWILIO_SENDER_ENV.TWILIO_ACCOUNT_SID,
    apiKeySid: TWILIO_SENDER_ENV.TWILIO_API_KEY_SID,
    apiKeySecret: TWILIO_SENDER_ENV.TWILIO_API_KEY_SECRET,
    messagingServiceSid: TWILIO_SENDER_ENV.TWILIO_MESSAGING_SERVICE_SID,
  });
  for (const name of Object.keys(TWILIO_SENDER_ENV)) {
    const env = /** @type {any} */ ({ ...TWILIO_SENDER_ENV, [name]: undefined });
    assert.equal(readTwilioSender(env), null, `without ${name}`);
  }
  const wrongPrefix = { ...TWILIO_SENDER_ENV, TWILIO_ACCOUNT_SID: `SK${"7".repeat(32)}` };
  assert.equal(readTwilioSender(/** @type {any} */ (wrongPrefix)), null);
  const pathTrick = { ...TWILIO_SENDER_ENV, TWILIO_ACCOUNT_SID: `AC${"7".repeat(29)}/..` };
  assert.equal(readTwilioSender(/** @type {any} */ (pathTrick)), null);
});

test("asks Twilio's Messages API to send through the Messaging Service with the API key", () => {
  const { url, init } = buildTextRequest(SENDER, "+12125550123", "Hi & bye");
  assert.equal(
    url,
    `https://api.twilio.com/2010-04-01/Accounts/${SENDER.accountSid}/Messages.json`,
  );
  assert.equal(init.method, "POST");
  const expected = btoa(`${SENDER.apiKeySid}:${SENDER.apiKeySecret}`);
  assert.equal(init.headers.Authorization, `Basic ${expected}`);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(init.body)), {
    To: "+12125550123",
    MessagingServiceSid: SENDER.messagingServiceSid,
    Body: "Hi & bye",
  });
});

test("says whether Twilio took the text, and never throws", async (context) => {
  context.mock.method(console, "warn", () => {});
  const accepted = createFakeFetch(201);
  assert.equal(await sendText(accepted.fetcher, SENDER, "+12125550123", "Hi"), true);
  assert.ok(accepted.requests[0].init.signal instanceof AbortSignal);
  const refused = createFakeFetch(400);
  assert.equal(await sendText(refused.fetcher, SENDER, "+12125550123", "Hi"), false);
  const unreachable = createFakeFetch(new Error("offline"));
  assert.equal(await sendText(unreachable.fetcher, SENDER, "+12125550123", "Hi"), false);
});

test("logs no phone number or text when a send fails", async (context) => {
  const warn = context.mock.method(console, "warn", () => {});
  await sendText(createFakeFetch(400).fetcher, SENDER, "+12125550123", "secret words");
  const logged = warn.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
  assert.doesNotMatch(logged, /5550123|secret words/);
});

test("only retries a temporary HTTP failure", async (context) => {
  context.mock.method(console, "warn", () => {});
  for (const status of [429, 503]) {
    assert.equal(
      await trySendText(createFakeFetch(status).fetcher, SENDER, "+12125550123", "Hi"),
      "retry",
    );
  }
  assert.equal(
    await trySendText(createFakeFetch(400).fetcher, SENDER, "+12125550123", "Hi"),
    "failed",
  );
  const unreachable = createFakeFetch(new Error("offline"));
  assert.equal(await trySendText(unreachable.fetcher, SENDER, "+12125550123", "Hi"), "failed");
});
