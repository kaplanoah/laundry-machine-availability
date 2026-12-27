import test from "node:test";
import assert from "node:assert/strict";
import { createConsentsTable, recordConsent, recordOptOut } from "../worker/src/consents.js";
import {
  createPendingTextsTable,
  findNextTextAttempt,
  forgetPendingTexts,
  queueTexts,
  sendPendingTexts,
} from "../worker/src/pending-texts.js";
import { readTwilioSender } from "../worker/src/twilio-send.js";
import { createWatchesTable } from "../worker/src/watches.js";
import { createPhoneNumbersTable } from "../worker/src/phone-numbers.js";
import { createSqlStorage } from "./fake-store.js";
import { createFakeFetch, TWILIO_SENDER_ENV } from "./twilio-sender.js";

const PHONE = "+12125550123";
const PHONE_ID = "phone-id";
const NOW = 1_800_000_000_000;
const SENDER = readTwilioSender(/** @type {any} */ (TWILIO_SENDER_ENV));

/** @param {string} phoneId */
const readPhoneNumber = (phoneId) => (phoneId === PHONE_ID ? PHONE : null);

function createTextQueue() {
  const sql = createSqlStorage();
  createConsentsTable(sql);
  createWatchesTable(sql);
  createPendingTextsTable(sql);
  createPhoneNumbersTable(sql);
  recordConsent(sql, { phoneId: PHONE_ID, consentedAt: NOW, consentText: "I agree." });
  return sql;
}

test("persists a failed text, retries when due, then removes it on acceptance", async (context) => {
  context.mock.method(console, "warn", () => {});
  const sql = createTextQueue();
  queueTexts(sql, [{ phoneId: PHONE_ID, body: "The washer just finished." }], false, NOW);
  const unavailable = createFakeFetch(503);
  /** @type {number[]} */
  const alarms = [];
  /** @param {number} at */
  async function arm(at) {
    alarms.push(at);
  }
  await sendPendingTexts(sql, NOW, unavailable.fetcher, SENDER, null, readPhoneNumber, arm);
  assert.equal(unavailable.requests.length, 1);
  const retryAt = NOW + 60_000;
  assert.deepEqual(alarms, [retryAt]);
  assert.equal(findNextTextAttempt(sql), retryAt);

  const accepted = createFakeFetch(201);
  await sendPendingTexts(sql, retryAt - 1, accepted.fetcher, SENDER, null, readPhoneNumber, arm);
  assert.equal(accepted.requests.length, 0);
  await sendPendingTexts(sql, retryAt, accepted.fetcher, SENDER, null, readPhoneNumber, arm);
  assert.equal(accepted.requests.length, 1);
  assert.equal(new URLSearchParams(String(accepted.requests[0].init.body)).get("To"), PHONE);
  assert.equal(findNextTextAttempt(sql), null);
  await sendPendingTexts(
    sql,
    retryAt + 60_000,
    accepted.fetcher,
    SENDER,
    null,
    readPhoneNumber,
    arm,
  );
  assert.equal(accepted.requests.length, 1);
});

test("caps temporary failures at three attempts", async (context) => {
  context.mock.method(console, "warn", () => {});
  const sql = createTextQueue();
  queueTexts(sql, [{ phoneId: PHONE_ID, body: "Sensor alert." }], true, NOW);
  const unavailable = createFakeFetch(429);
  for (let attempt = 0; attempt < 4; attempt++) {
    await sendPendingTexts(
      sql,
      NOW + attempt * 60_000,
      unavailable.fetcher,
      SENDER,
      PHONE_ID,
      readPhoneNumber,
      async () => {},
    );
  }
  assert.equal(unavailable.requests.length, 3);
  assert.equal(findNextTextAttempt(sql), null);
});

test("checks current consent and owner before each send and can erase pending texts", async () => {
  const sql = createTextQueue();
  const text = { phoneId: PHONE_ID, body: "Sensor alert." };
  queueTexts(sql, [text, text], true, NOW);
  const accepted = createFakeFetch(201);
  await sendPendingTexts(sql, NOW, accepted.fetcher, SENDER, null, readPhoneNumber, async () => {});
  assert.equal(accepted.requests.length, 0);
  assert.equal(findNextTextAttempt(sql), null);

  queueTexts(sql, [text], false, NOW);
  recordOptOut(sql, PHONE_ID, NOW);
  await sendPendingTexts(
    sql,
    NOW,
    accepted.fetcher,
    SENDER,
    PHONE_ID,
    readPhoneNumber,
    async () => {},
  );
  assert.equal(accepted.requests.length, 0);
  assert.equal(findNextTextAttempt(sql), null);

  queueTexts(sql, [text], false, NOW);
  assert.equal(forgetPendingTexts(sql, PHONE_ID), 1);
  assert.equal(findNextTextAttempt(sql), null);
});

test("drops a text whose number can't be read, and says so without naming it", async (context) => {
  const warn = context.mock.method(console, "warn", () => {});
  const sql = createTextQueue();
  queueTexts(sql, [{ phoneId: PHONE_ID, body: "Sensor alert." }], false, NOW);
  const accepted = createFakeFetch(201);
  await sendPendingTexts(
    sql,
    NOW,
    accepted.fetcher,
    SENDER,
    null,
    () => null,
    async () => {},
  );
  assert.equal(accepted.requests.length, 0);
  assert.equal(findNextTextAttempt(sql), null);
  assert.equal(warn.mock.callCount(), 1);
});
