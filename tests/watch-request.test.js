import test from "node:test";
import assert from "node:assert/strict";
import { recordConsent } from "../worker/src/consents.js";
import { listWatchedSensors } from "../worker/src/watches.js";
import {
  WATCH_REQUEST_REPLIES,
  answerWatchRequest,
  decideWatchRequest,
} from "../worker/src/watch-request.js";
import { createFakeStore } from "./fake-store.js";
import { TWILIO_SENDER_ENV } from "./twilio-sender.js";

const ACCESS_CODE = "c".repeat(16);
const PHONE = "+12125550123";
const NOW = 1_000_000;
/** @type {import("../worker/src/machine-status.js").MachineStatus} */
const RUNNING = {
  kind: "running",
  startedAt: NOW - 60_000,
  expectedEndAt: NOW + 3_000_000,
  longEndAt: NOW + 5_000_000,
  runningLong: false,
};

test("starts a watch only for a signed-up number, while a cycle runs, when texts can go out", () => {
  const ready = { isSignedUp: true, status: RUNNING, canSendTexts: true };
  assert.equal(decideWatchRequest(ready), "started");
  assert.equal(decideWatchRequest({ ...ready, canSendTexts: false }), "cannot-text");
  assert.equal(decideWatchRequest({ ...ready, isSignedUp: false }), "not-signed-up");
  assert.equal(decideWatchRequest({ ...ready, status: { kind: "available" } }), "not-in-use");
});

/**
 * @param {{ code?: string, phone?: string }} options
 */
function createRequest({ code = ACCESS_CODE, phone = "212-555-0123" }) {
  const body = new URLSearchParams({ phone });
  return new Request("https://example.com/notify", {
    method: "POST",
    headers: { Authorization: `Bearer ${code}`, "CF-Connecting-IP": "203.0.113.7" },
    body,
  });
}

function createEnv() {
  const fake = createFakeStore();
  const store = { ...fake.store, readMachineStatus: () => RUNNING };
  const env = { ACCESS_CODE, ...TWILIO_SENDER_ENV, STORE: { getByName: () => store } };
  return { env, sql: fake.sql };
}

test("Siri's Yes opens a watch for a signed-up number", async () => {
  const { env, sql } = createEnv();
  recordConsent(sql, { phoneNumber: PHONE, consentedAt: 1, consentText: "I agree." });
  const response = await answerWatchRequest(createRequest({}), env, NOW);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), WATCH_REQUEST_REPLIES.started);
  assert.deepEqual(listWatchedSensors(sql), ["washer"]);
});

test("refuses a number that never signed up, a bad number, and a wrong code", async () => {
  const { env, sql } = createEnv();
  const unknown = await answerWatchRequest(createRequest({}), env, NOW);
  assert.equal(await unknown.text(), WATCH_REQUEST_REPLIES["not-signed-up"]);
  const badNumber = await answerWatchRequest(createRequest({ phone: "call me" }), env, NOW);
  assert.equal(badNumber.status, 400);
  const wrongCode = await answerWatchRequest(createRequest({ code: "guess" }), env, NOW);
  assert.equal(wrongCode.status, 401);
  assert.deepEqual(listWatchedSensors(sql), []);
});
