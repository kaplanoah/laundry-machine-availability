import test from "node:test";
import assert from "node:assert/strict";
import { recordConsent, recordOptOut, forgetPhoneNumber } from "../worker/src/consents.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import { decideWatch, replyToText } from "../worker/src/incoming-text.js";
import { recordReading } from "../worker/src/readings.js";
import { collectWatchTexts } from "../worker/src/watch-texts.js";
import {
  WATCH_EXPIRES_MS,
  WATCH_OFFER_MS,
  readWatchAnswer,
  listWatchedSensors,
  purgeOldWatchOffers,
  recordWatch,
  recordWatchOffer,
} from "../worker/src/watches.js";
import { createFakeStore, writeTestPhoneId } from "./fake-store.js";
import { createSensorReading } from "./sensor-reading-fixture.js";
import { FRONT_LOADER_CYCLE, IDLE, simulateReadings } from "./simulated-readings.js";

const START = 1_800_000_000_000;
const PHONE = "+12125550123";
const PHONE_ID = writeTestPhoneId(PHONE);
const VOICE = { brandName: "Alex Sample", timeZone: "UTC", canSendTexts: true, phrase: null };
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
  recordConsent(fake.sql, { phoneId: PHONE_ID, consentedAt: 1, consentText: "I agree." });
  return fake;
}

test("knows a request to be texted when the washer is done", () => {
  for (const body of [
    "YES",
    "yes",
    "Yes please",
    "Yeah",
    "yep",
    "Sure",
    "notify me",
    "Notify",
    "let me know when it's done",
    "text me when free",
  ]) {
    assert.equal(readWatchAnswer(body), "request", body);
  }
  for (const body of [
    "Ok thanks",
    "okay",
    "thanks!",
    "Thank you",
    "k",
    "sounds good",
    "Ok, thanks.",
  ]) {
    assert.equal(readWatchAnswer(body), "acknowledgement", body);
  }
  for (const body of [
    "washer?",
    "is it free",
    "known issue?",
    "yesterday's load?",
    "no thanks",
    "Nah",
    "ok, not now",
    "thanks but no",
    "okra?",
    "ok is it done yet?",
    "thanks, when did it start?",
    "ok?",
    "yes is it running",
    "Thanks for the info, what about tomorrow",
    "k" + "kk".repeat(5000) + "?",
  ]) {
    assert.equal(readWatchAnswer(body), null, body);
  }
});

test("offers or starts a watch only while a cycle runs and texts can be sent", () => {
  assert.equal(decideWatch(RUNNING, false, true), "offer");
  assert.equal(decideWatch(RUNNING, true, true), "started");
  assert.equal(decideWatch(RUNNING, true, false), null);
  assert.equal(decideWatch({ kind: "available" }, true, true), null);
  assert.equal(decideWatch({ kind: "finished", endedAt: START }, true, true), null);
  assert.equal(decideWatch({ kind: "unknown", lastReadingAt: null }, true, true), null);
});

test("a busy washer's reply offers a text, and asking for one opens a watch", async () => {
  const { store, sql } = createSignedUpStore();
  const busyStore = { ...store, readMachineStatus: () => RUNNING };
  const asked = { phoneNumber: PHONE, keyword: null };
  const status = await replyToText({ ...asked, body: "washer?" }, busyStore, VOICE, START);
  assert.match(String(status), /Want a text when this cycle is done\?$/);
  assert.deepEqual(listWatchedSensors(sql), []);
  const watching = await replyToText({ ...asked, body: "Ok thanks" }, busyStore, VOICE, START);
  assert.match(String(watching), /Got it\. Will text you when this cycle finishes\.$/);
  assert.deepEqual(listWatchedSensors(sql), ["washer"]);
});

test("ok or thanks opens a watch only as an answer to a recent offer", async () => {
  const { store, sql } = createSignedUpStore();
  const busyStore = { ...store, readMachineStatus: () => RUNNING };
  const asked = { phoneNumber: PHONE, keyword: null };
  /**
   * @param {string} body
   * @param {number} at
   */
  const ask = (body, at) => replyToText({ ...asked, body }, busyStore, VOICE, at);

  // Thanks with no offer before it, as after the sign-up confirmation, just gets the status.
  assert.match(String(await ask("thanks", START)), /Want a text when this cycle is done\?$/);
  assert.deepEqual(listWatchedSensors(sql), []);

  // That reply made an offer, but an answer after WATCH_OFFER_MS is too late.
  assert.doesNotMatch(String(await ask("ok", START + WATCH_OFFER_MS)), /Got it/);
  assert.deepEqual(listWatchedSensors(sql), []);

  // A fresh offer answered in time opens a watch, and the offer is used up.
  assert.match(String(await ask("ok thanks", START + WATCH_OFFER_MS + 60_000)), /Got it/);
  assert.deepEqual(listWatchedSensors(sql), ["washer"]);
  assert.deepEqual(sql.exec("SELECT * FROM sms_watch_offers").toArray(), []);
});

test("asking while the washer is free just answers, and opens no watch", async () => {
  const { store, sql } = createSignedUpStore();
  const freeStore = { ...store, readMachineStatus: () => ({ kind: "available" }) };
  const reply = await replyToText(
    { phoneNumber: PHONE, body: "notify me", keyword: null },
    /** @type {any} */ (freeStore),
    VOICE,
    START,
  );
  assert.match(
    String(reply),
    /The washing machine is available right now\. Reply STOP to opt out\.$/,
  );
  assert.deepEqual(listWatchedSensors(sql), []);
});

test("texts each watcher once when the cycle ends, and not while it runs", () => {
  const { sql } = createSignedUpStore();
  const running = playReadings(sql, FRONT_LOADER_CYCLE.slice(0, 2));
  recordWatch(sql, PHONE_ID, "washer", running);
  assert.deepEqual(collectWatchTexts(sql, running, DETECTION_SETTINGS), []);
  const ended = playReadings(sql, [...FRONT_LOADER_CYCLE, { minutes: 12, ...IDLE }]);
  assert.deepEqual(collectWatchTexts(sql, ended, DETECTION_SETTINGS), [
    { phoneId: PHONE_ID, body: "The washing machine just finished. Clothes may still be inside." },
  ]);
  assert.deepEqual(collectWatchTexts(sql, ended + 60_000, DETECTION_SETTINGS), []);
  assert.deepEqual(listWatchedSensors(sql), []);
});

test("a watch that outlasts its limit ends with a text saying so", () => {
  const { sql } = createSignedUpStore();
  const running = playReadings(sql, FRONT_LOADER_CYCLE.slice(0, 2));
  recordWatch(sql, PHONE_ID, "washer", running - WATCH_EXPIRES_MS);
  const texts = collectWatchTexts(sql, running + 20 * 60_000, DETECTION_SETTINGS);
  assert.equal(texts.length, 1);
  assert.match(texts[0].body, /couldn't confirm the washing machine finished within 4 hours/i);
});

test("STOP and a deletion request end a watch and any offer of one", () => {
  const { sql } = createSignedUpStore();
  const listOffers = () => sql.exec("SELECT * FROM sms_watch_offers").toArray();
  recordWatch(sql, PHONE_ID, "washer", START);
  recordWatchOffer(sql, PHONE_ID, START);
  recordOptOut(sql, PHONE_ID, START);
  assert.deepEqual(listWatchedSensors(sql), []);
  assert.deepEqual(listOffers(), []);
  recordWatch(sql, PHONE_ID, "washer", START);
  recordWatchOffer(sql, PHONE_ID, START);
  assert.ok(forgetPhoneNumber(sql, PHONE_ID) >= 3);
  assert.deepEqual(listWatchedSensors(sql), []);
  assert.deepEqual(listOffers(), []);
});

test("silence during a cycle does not close or text a watch", () => {
  const { sql } = createSignedUpStore();
  const running = playReadings(sql, FRONT_LOADER_CYCLE.slice(0, 2));
  recordWatch(sql, PHONE_ID, "washer", running);
  assert.deepEqual(collectWatchTexts(sql, running + 11 * 60_000, DETECTION_SETTINGS), []);
  assert.deepEqual(listWatchedSensors(sql), ["washer"]);
});

test("deletes an unanswered offer once it can't be answered, with nothing else going on", () => {
  const { sql } = createSignedUpStore();
  const listOffers = () => sql.exec("SELECT phone_number FROM sms_watch_offers").toArray();
  assert.equal(purgeOldWatchOffers(sql, START), null);
  recordWatchOffer(sql, PHONE_ID, START);
  recordWatchOffer(sql, "other-id", START + 60_000);
  assert.equal(purgeOldWatchOffers(sql, START + WATCH_OFFER_MS - 1), START + WATCH_OFFER_MS);
  assert.equal(listOffers().length, 2);
  assert.equal(purgeOldWatchOffers(sql, START + WATCH_OFFER_MS), START + WATCH_OFFER_MS + 60_000);
  assert.deepEqual(listOffers(), [{ phone_number: "other-id" }]);
  assert.equal(purgeOldWatchOffers(sql, START + WATCH_OFFER_MS + 60_000), null);
  assert.deepEqual(listOffers(), []);
});
