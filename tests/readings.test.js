import test from "node:test";
import assert from "node:assert/strict";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import {
  READINGS_KEPT_MS,
  readDetectionState,
  readMachineStatus,
  readRecentCycles,
  recordReading,
} from "../worker/src/readings.js";
import { createFakeStore } from "./fake-store.js";
import { FRONT_LOADER_CYCLE, IDLE, simulateReadings } from "./simulated-readings.js";

const START = 1_800_000_000_000;

/** @param {{ vibration: number, loudness: number }} measurements */
function createReading(measurements) {
  return { sensor: "washer", light: 80, battery: 3.9, ...measurements };
}

test("keeps each reading, stamped when it arrived", () => {
  const { sql } = createFakeStore();
  recordReading(sql, createReading({ vibration: 30, loudness: -40 }), START, DETECTION_SETTINGS);
  assert.deepEqual(sql.exec("SELECT * FROM readings").toArray(), [
    { sensor: "washer", received_at: START, vibration: 30, loudness: -40, light: 80, battery: 3.9 },
  ]);
});

test("moves detection forward and logs the cycle a front-loader runs", () => {
  const { sql } = createFakeStore();
  const readings = simulateReadings(START, [...FRONT_LOADER_CYCLE, { minutes: 12, ...IDLE }]);
  for (const { at, ...measurements } of readings) {
    recordReading(sql, createReading(measurements), at, DETECTION_SETTINGS);
  }
  assert.deepEqual(sql.exec("SELECT * FROM cycles").toArray(), [
    { sensor: "washer", started_at: START + 30_000, ended_at: START + 54 * 60_000 },
  ]);
  const state = readDetectionState(sql, "washer");
  assert.equal(state.startedAt, null);
  assert.equal(state.lastReadingAt, readings.at(-1)?.at);
});

test("keeps detection apart for each sensor", () => {
  const { sql } = createFakeStore();
  recordReading(sql, createReading({ vibration: 30, loudness: -40 }), START, DETECTION_SETTINGS);
  assert.equal(readDetectionState(sql, "washer").lastReadingAt, START);
  assert.equal(readDetectionState(sql, "dryer").lastReadingAt, null);
});

test("drops readings older than the keeping time", () => {
  const { sql } = createFakeStore();
  const quiet = createReading(IDLE);
  recordReading(sql, quiet, START, DETECTION_SETTINGS);
  recordReading(sql, quiet, START + READINGS_KEPT_MS, DETECTION_SETTINGS);
  assert.equal(sql.exec("SELECT * FROM readings").toArray().length, 2);
  recordReading(sql, quiet, START + READINGS_KEPT_MS + 1, DETECTION_SETTINGS);
  assert.deepEqual(sql.exec("SELECT received_at FROM readings ORDER BY received_at").toArray(), [
    { received_at: START + READINGS_KEPT_MS },
    { received_at: START + READINGS_KEPT_MS + 1 },
  ]);
});

test("reads a machine's status from its detection and its past cycles", () => {
  const { sql } = createFakeStore();
  const cycleLengthsMs = [40, 42, 44].map((minutes) => minutes * 60_000);
  cycleLengthsMs.forEach((length, index) => {
    const startedAt = START - (index + 1) * 24 * 60 * 60_000;
    sql.exec(
      "INSERT INTO cycles (sensor, started_at, ended_at) VALUES (?, ?, ?)",
      "washer",
      startedAt,
      startedAt + length,
    );
  });
  const readings = simulateReadings(START, FRONT_LOADER_CYCLE.slice(0, 2));
  for (const { at, ...measurements } of readings) {
    recordReading(sql, createReading(measurements), at, DETECTION_SETTINGS);
  }
  const now = readings.at(-1)?.at ?? START;
  assert.deepEqual(readMachineStatus(sql, "washer", now, DETECTION_SETTINGS), {
    kind: "running",
    startedAt: START + 30_000,
    expectedEndAt: START + 30_000 + 42 * 60_000,
    longEndAt: START + 30_000 + 44 * 60_000,
    runningLong: false,
  });
  assert.deepEqual(readMachineStatus(sql, "dryer", now, DETECTION_SETTINGS), {
    kind: "unknown",
    lastReadingAt: null,
  });
});

test("reads only the most recent cycles, oldest first", () => {
  const { sql } = createFakeStore();
  for (let index = 0; index < 105; index += 1) {
    sql.exec(
      "INSERT INTO cycles (sensor, started_at, ended_at) VALUES (?, ?, ?)",
      "washer",
      index * 10,
      index * 10 + 5,
    );
  }
  const cycles = readRecentCycles(sql, "washer");
  assert.equal(cycles.length, 100);
  assert.deepEqual(cycles[0], { startedAt: 50, endedAt: 55 });
  assert.deepEqual(cycles.at(-1), { startedAt: 1040, endedAt: 1045 });
});
