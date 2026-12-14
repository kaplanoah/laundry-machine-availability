import test from "node:test";
import assert from "node:assert/strict";
import { recordConsent, recordOptOut, forgetPhoneNumber } from "../worker/src/consents.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import { decideWatch, replyToText } from "../worker/src/incoming-text.js";
import { recordReading } from "../worker/src/readings.js";
import { collectWatchTexts, sendWatchTexts } from "../worker/src/watch-texts.js";
import { readTwilioSender } from "../worker/src/twilio-send.js";
import {
  WATCH_EXPIRES_MS,
  isWatchRequest,
  listWatchedSensors,
  recordWatch,
} from "../worker/src/watches.js";
import { createFakeStore } from "./fake-store.js";
import { createSensorReading } from "./sensor-reading-fixture.js";
import { FRONT_LOADER_CYCLE, IDLE, simulateReadings } from "./simulated-readings.js";
import { TWILIO_SENDER_ENV, createFakeFetch } from "./twilio-sender.js";

const START = 1_800_000_000_000;
const PHONE = "+12125550123";
const VOICE = { brandName: "Alex Sample", timeZone: "UTC", canSendTexts: true };
/** @type {import("../worker/src/machine-status.js").MachineStatus} */
const RUNNING = {
  kind: "running",
  startedAt: START,
  expectedEndAt: START + 3_600_000,
  longEndAt: START + 5_400_000,
  runningLong: false,
};

/**
 * Feeds the store a sensor's readings through some phases.
 * @param {import("../worker/src/attempts.js").SqlStorage} sql
 * @param {import("./simulated-readings.js").Phase[]} phases
 */
function playReadings(sql, phases) {
  const readings = simulateReadings(START, phases);
  for (const { at, ...measurements } of readings) {
    const reading = createSensorReading({ light: 80, ...measurements });
    recordReading(sql, reading, at, DETECTION_SETTINGS);
  }
  return /** @type {number} */ (readings.at(-1)?.at);
}

function createSignedUpStore() {
  const fake = createFakeStore();
  recordConsent(fake.sql, { phoneNumber: PHONE, consentedAt: 1, consentText: "I agree." });
  return fake;
}

test("knows a request to be texted when the washer is done", () => {
  for (const body of ["notify me", "Notify", "let me know when it's done", "text me when free"]) {
    assert.equal(isWatchRequest(body), true, body);
  }
  for (const body of ["washer?", "is it free", "known issue?"]) {
    assert.equal(isWatchRequest(body), false, body);
  }
});

test("offers or starts a watch only while a cycle runs and texts can be sent", () => {
  assert.equal(decideWatch(RUNNING, false, true), "offer");
  assert.equal(decideWatch(RUNNING, true, true), "started");
  assert.equal(decideWatch(RUNNING, true, false), null);
  assert.equal(decideWatch({ kind: "free" }, true, true), null);
  assert.equal(decideWatch({ kind: "finished", endedAt: START }, true, true), null);
  assert.equal(decideWatch({ kind: "unknown", lastReadingAt: null }, true, true), null);
});

test("a busy washer's reply offers a text, and asking for one opens a watch", async () => {
  const { store, sql } = createSignedUpStore();
  const busyStore = { ...store, readMachineStatus: () => RUNNING };
  const asked = { phoneNumber: PHONE, keyword: null };
  const status = await replyToText({ ...asked, body: "washer?" }, busyStore, VOICE, START);
  assert.match(String(status), /Reply "notify" to get a text when it's done\.$/);
  assert.deepEqual(listWatchedSensors(sql), []);
  const watching = await replyToText({ ...asked, body: "notify me" }, busyStore, VOICE, START);
  assert.match(String(watching), /We'll text you when it finishes\.$/);
  assert.deepEqual(listWatchedSensors(sql), ["washer"]);
});

test("asking while the washer is free just answers, and opens no watch", async () => {
  const { store, sql } = createSignedUpStore();
  const freeStore = { ...store, readMachineStatus: () => ({ kind: "free" }) };
  const reply = await replyToText(
    { phoneNumber: PHONE, body: "notify me", keyword: null },
    /** @type {any} */ (freeStore),
    VOICE,
    START,
  );
  assert.match(String(reply), /The washer is free right now\. Reply STOP to opt out\.$/);
  assert.deepEqual(listWatchedSensors(sql), []);
});

test("texts each watcher once when the cycle ends, and not while it runs", () => {
  const { sql } = createSignedUpStore();
  const running = playReadings(sql, FRONT_LOADER_CYCLE.slice(0, 2));
  recordWatch(sql, PHONE, "washer", running);
  assert.deepEqual(collectWatchTexts(sql, running, DETECTION_SETTINGS), []);
  const ended = playReadings(sql, [...FRONT_LOADER_CYCLE, { minutes: 12, ...IDLE }]);
  assert.deepEqual(collectWatchTexts(sql, ended, DETECTION_SETTINGS), [
    { phoneNumber: PHONE, body: "The washer just finished. Clothes may still be inside." },
  ]);
  assert.deepEqual(collectWatchTexts(sql, ended + 60_000, DETECTION_SETTINGS), []);
  assert.deepEqual(listWatchedSensors(sql), []);
});

test("a watch that outlasts its limit ends with a text saying so", () => {
  const { sql } = createSignedUpStore();
  const running = playReadings(sql, FRONT_LOADER_CYCLE.slice(0, 2));
  recordWatch(sql, PHONE, "washer", running - WATCH_EXPIRES_MS);
  const texts = collectWatchTexts(sql, running, DETECTION_SETTINGS);
  assert.equal(texts.length, 1);
  assert.match(texts[0].body, /still looks busy after 4 hours/);
});

test("STOP and a deletion request end a watch", () => {
  const { sql } = createSignedUpStore();
  recordWatch(sql, PHONE, "washer", START);
  recordOptOut(sql, PHONE, START);
  assert.deepEqual(listWatchedSensors(sql), []);
  recordWatch(sql, PHONE, "washer", START);
  assert.ok(forgetPhoneNumber(sql, PHONE) >= 2);
  assert.deepEqual(listWatchedSensors(sql), []);
});

test("sends every due text, even after one fails", async (context) => {
  context.mock.method(console, "warn", () => {});
  const sender = /** @type {import("../worker/src/twilio-send.js").TwilioSender} */ (
    readTwilioSender(/** @type {any} */ (TWILIO_SENDER_ENV))
  );
  const fake = createFakeFetch(500);
  await sendWatchTexts(fake.fetcher, sender, [
    { phoneNumber: PHONE, body: "one" },
    { phoneNumber: "+12125550188", body: "two" },
  ]);
  assert.equal(fake.requests.length, 2);
});
