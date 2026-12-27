import test from "node:test";
import assert from "node:assert/strict";
import { recordConsent, recordOptOut } from "../worker/src/consents.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import {
  CHARGED_VOLTS,
  LOW_BATTERY_VOLTS,
  collectHealthTexts,
  decideHealthChange,
  findNextHealthCheck,
  needsHealthCheck,
  readSensorHealth,
  readSensorSummaries,
  summarizeSensorHealth,
  writeHealthText,
} from "../worker/src/health.js";
import { recordReading } from "../worker/src/readings.js";
import { createFakeStore, writeTestPhoneId } from "./fake-store.js";
import { createSensorReading } from "./sensor-reading-fixture.js";

const NOW = Date.UTC(2026, 11, 14, 18, 10);
const OWNER = writeTestPhoneId("+12125550123");
const OFFLINE_MS = DETECTION_SETTINGS.offlineAfterMs;
const HEALTHY = { sensor: "washer", lastReadingAt: NOW, battery: 3.9 };

/** @param {number} [battery] */
function createReading(battery = 3.9) {
  return createSensorReading({ vibration: 2, loudness: -70, light: 80, battery });
}

function createOwnerStore() {
  const fake = createFakeStore();
  recordConsent(fake.sql, { phoneId: OWNER, consentedAt: 1, consentText: "I agree." });
  return fake;
}

test("opens an alert once when a sensor goes quiet or its battery runs low", () => {
  const none = new Set();
  assert.deepEqual(decideHealthChange(HEALTHY, none, NOW + OFFLINE_MS - 1, DETECTION_SETTINGS), {
    open: [],
    close: [],
  });
  assert.deepEqual(decideHealthChange(HEALTHY, none, NOW + OFFLINE_MS, DETECTION_SETTINGS), {
    open: ["offline"],
    close: [],
  });
  const low = { ...HEALTHY, battery: LOW_BATTERY_VOLTS - 0.01 };
  assert.deepEqual(decideHealthChange(low, none, NOW, DETECTION_SETTINGS).open, ["low-battery"]);
  const open = new Set(/** @type {const} */ (["offline", "low-battery"]));
  assert.deepEqual(decideHealthChange(low, open, NOW + OFFLINE_MS, DETECTION_SETTINGS), {
    open: [],
    close: [],
  });
});

test("closes an alert when the sensor reports again or the battery is charged", () => {
  const open = new Set(/** @type {const} */ (["offline", "low-battery"]));
  assert.deepEqual(decideHealthChange(HEALTHY, open, NOW, DETECTION_SETTINGS).close, [
    "offline",
    "low-battery",
  ]);
  // Just above the low mark isn't charged yet, so a sagging battery doesn't flap.
  const barely = { ...HEALTHY, battery: LOW_BATTERY_VOLTS + 0.05 };
  assert.deepEqual(decideHealthChange(barely, open, NOW, DETECTION_SETTINGS).close, ["offline"]);
});

test("says what's wrong and what to do about it", () => {
  assert.equal(
    writeHealthText("offline", HEALTHY, NOW + OFFLINE_MS, "UTC"),
    "Sensor alert: The washing machine sensor hasn't reported since 6:10 PM UTC. Check that the bridge upstairs has power and Wi-Fi, then the sensor's battery.",
  );
  assert.equal(
    writeHealthText("low-battery", { ...HEALTHY, battery: 3.456 }, NOW, "UTC"),
    "Sensor alert: The washing machine sensor's battery is low (3.46 V). Charge the battery within a day or two.",
  );
  assert.equal(
    writeHealthText("back", HEALTHY, NOW, "UTC"),
    "The washing machine sensor is reporting again.",
  );
});

test("reads each sensor's newest reading", () => {
  const { sql } = createFakeStore();
  recordReading(sql, createReading(3.9), NOW, DETECTION_SETTINGS);
  recordReading(sql, createReading(3.7), NOW + 30_000, DETECTION_SETTINGS);
  assert.deepEqual(readSensorHealth(sql), [
    { sensor: "washer", lastReadingAt: NOW + 30_000, battery: 3.7 },
  ]);
});

test("texts the owner once when the sensor goes quiet, and again when it's back", () => {
  const { sql } = createOwnerStore();
  recordReading(sql, createReading(), NOW, DETECTION_SETTINGS);
  const collect = (/** @type {number} */ at) =>
    collectHealthTexts(sql, OWNER, at, DETECTION_SETTINGS, "UTC").map((text) => text.body);
  assert.deepEqual(collect(NOW + 1000), []);
  assert.match(collect(NOW + OFFLINE_MS)[0], /hasn't reported since/);
  assert.deepEqual(collect(NOW + OFFLINE_MS + 60_000), []);
  recordReading(sql, createReading(), NOW + 2 * OFFLINE_MS, DETECTION_SETTINGS);
  assert.deepEqual(collect(NOW + 2 * OFFLINE_MS), [
    "The washing machine sensor is reporting again.",
  ]);
});

test("texts the owner only while signed up, and tells them once they sign up again", () => {
  const { sql } = createOwnerStore();
  recordOptOut(sql, OWNER, NOW);
  recordReading(sql, createReading(3.4), NOW, DETECTION_SETTINGS);
  assert.deepEqual(collectHealthTexts(sql, OWNER, NOW, DETECTION_SETTINGS, "UTC"), []);
  recordConsent(sql, { phoneId: OWNER, consentedAt: NOW + 1, consentText: "I agree." });
  const texts = collectHealthTexts(sql, OWNER, NOW + 2, DETECTION_SETTINGS, "UTC");
  assert.equal(texts.length, 1);
  assert.match(texts[0].body, /battery is low/);
});

test("knows when to look next, and when a reading calls for a look now", () => {
  const { sql } = createOwnerStore();
  assert.equal(findNextHealthCheck(sql, NOW, DETECTION_SETTINGS), null);
  recordReading(sql, createReading(), NOW, DETECTION_SETTINGS);
  assert.equal(findNextHealthCheck(sql, NOW, DETECTION_SETTINGS), NOW + OFFLINE_MS);
  assert.equal(findNextHealthCheck(sql, NOW + OFFLINE_MS, DETECTION_SETTINGS), null);
  assert.equal(needsHealthCheck(sql, createReading()), false);
  assert.equal(needsHealthCheck(sql, createReading(3.4)), true);
  collectHealthTexts(sql, OWNER, NOW + OFFLINE_MS, DETECTION_SETTINGS, "UTC");
  assert.equal(needsHealthCheck(sql, createReading()), true);
});

test("sums up each sensor's health with no time or reading in it", () => {
  assert.deepEqual(summarizeSensorHealth(HEALTHY, NOW + OFFLINE_MS - 1, DETECTION_SETTINGS), {
    sensor: "washer",
    reporting: true,
    batteryLow: false,
    batteryCharged: true,
  });
  const quiet = summarizeSensorHealth(HEALTHY, NOW + OFFLINE_MS, DETECTION_SETTINGS);
  assert.equal(quiet.reporting, false);
  const low = { ...HEALTHY, battery: LOW_BATTERY_VOLTS - 0.01 };
  assert.deepEqual(summarizeSensorHealth(low, NOW, DETECTION_SETTINGS), {
    sensor: "washer",
    reporting: true,
    batteryLow: true,
    batteryCharged: false,
  });
  // Between low and charged is neither, so a monitor leaves a low-battery issue open.
  const between = { ...HEALTHY, battery: CHARGED_VOLTS - 0.01 };
  const middle = summarizeSensorHealth(between, NOW, DETECTION_SETTINGS);
  assert.equal(middle.batteryLow, false);
  assert.equal(middle.batteryCharged, false);
  assert.equal(
    summarizeSensorHealth({ ...HEALTHY, battery: LOW_BATTERY_VOLTS }, NOW, DETECTION_SETTINGS)
      .batteryLow,
    false,
  );
});

test("sums up every sensor that has reported", () => {
  const { sql } = createFakeStore();
  assert.deepEqual(readSensorSummaries(sql, NOW, DETECTION_SETTINGS), []);
  recordReading(sql, createReading(3.4), NOW, DETECTION_SETTINGS);
  assert.deepEqual(readSensorSummaries(sql, NOW + OFFLINE_MS, DETECTION_SETTINGS), [
    { sensor: "washer", reporting: false, batteryLow: true, batteryCharged: false },
  ]);
});
