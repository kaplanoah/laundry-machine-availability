import test from "node:test";
import assert from "node:assert/strict";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import { advanceDetection, createDetectionState } from "../worker/src/detection.js";
import { describeMachine } from "../worker/src/machine-status.js";
import { FRONT_LOADER_CYCLE, IDLE, simulateReadings } from "./simulated-readings.js";

const MINUTE_MS = 60_000;
const START = 1_800_000_000_000;
const CYCLE_LENGTH_MS = 60 * MINUTE_MS;
const LONG_CYCLE_MS = 90 * MINUTE_MS;

/**
 * Runs readings through detection and collects every cycle that ended.
 * @param {import("../worker/src/detection.js").Reading[]} readings
 */
function runDetection(readings) {
  let state = createDetectionState();
  /** @type {import("../worker/src/detection.js").Cycle[]} */
  const cycles = [];
  for (const reading of readings) {
    const step = advanceDetection(state, reading, DETECTION_SETTINGS);
    state = step.state;
    if (step.endedCycle !== null) cycles.push(step.endedCycle);
  }
  return { state, cycles };
}

/**
 * @param {import("../worker/src/detection.js").DetectionState} state
 * @param {number} now
 */
function describeAt(state, now) {
  return describeMachine(state, now, DETECTION_SETTINGS, {
    usualMs: CYCLE_LENGTH_MS,
    longMs: LONG_CYCLE_MS,
  });
}

test("finds one cycle through a front-loader's soak and drains, from its first turn to its spin", () => {
  const readings = simulateReadings(START, [
    { minutes: 5, ...IDLE },
    ...FRONT_LOADER_CYCLE,
    { minutes: 30, ...IDLE },
  ]);
  const firstTurn = START + 5 * MINUTE_MS + 30_000;
  const lastSpin = START + (5 + 54) * MINUTE_MS;
  const { cycles } = runDetection(readings);
  assert.deepEqual(cycles, [{ startedAt: firstTurn, endedAt: lastSpin }]);
});

test("says running, with an expected end, from start through the quiet soak", () => {
  const readings = simulateReadings(START, FRONT_LOADER_CYCLE);
  const duringSoak = START + 30 * MINUTE_MS;
  const { state } = runDetection(readings.filter((reading) => reading.at <= duringSoak));
  assert.deepEqual(describeAt(state, duringSoak), {
    kind: "running",
    startedAt: START + 30_000,
    expectedEndAt: START + 30_000 + CYCLE_LENGTH_MS,
    longEndAt: START + 30_000 + LONG_CYCLE_MS,
    runningLong: false,
  });
});

test("marks a cycle that runs past its usual length as running long", () => {
  const longCycle = [...FRONT_LOADER_CYCLE, { minutes: 20, vibration: 40, loudness: -42 }];
  const readings = simulateReadings(START, longCycle);
  const startedAt = START + 30_000;
  /** @param {number} now */
  const describeRun = (now) => {
    const { state } = runDetection(readings.filter((reading) => reading.at <= now));
    return describeAt(state, now);
  };
  const usualEnd = startedAt + CYCLE_LENGTH_MS;
  assert.deepEqual(describeRun(usualEnd - 30_000), {
    kind: "running",
    startedAt,
    expectedEndAt: usualEnd,
    longEndAt: startedAt + LONG_CYCLE_MS,
    runningLong: false,
  });
  assert.deepEqual(describeRun(usualEnd + 10 * MINUTE_MS), {
    kind: "running",
    startedAt,
    expectedEndAt: usualEnd,
    longEndAt: startedAt + LONG_CYCLE_MS,
    runningLong: true,
  });
});

test("says finished after the machine stops, then free once laundry has likely been taken", () => {
  const readings = simulateReadings(START, [...FRONT_LOADER_CYCLE, { minutes: 50, ...IDLE }]);
  const lastSpin = START + 54 * MINUTE_MS;
  /** @param {number} minutesAfter */
  const describeAfter = (minutesAfter) => {
    const now = lastSpin + minutesAfter * MINUTE_MS;
    const { state } = runDetection(readings.filter((reading) => reading.at <= now));
    return describeAt(state, now).kind;
  };
  assert.equal(describeAfter(9), "running");
  assert.equal(describeAfter(10), "finished");
  assert.equal(describeAfter(29), "finished");
  assert.equal(describeAfter(30), "available");
});

test("ignores bumps, and noise from people or other machines while the drum is still", () => {
  const readings = simulateReadings(START, [
    { minutes: 1.5, vibration: 80, loudness: -50 },
    { minutes: 1, ...IDLE },
    { minutes: 1.5, vibration: 80, loudness: -50 },
    { minutes: 5, ...IDLE },
    { minutes: 30, vibration: 3, loudness: -20 },
  ]);
  const { state, cycles } = runDetection(readings);
  assert.deepEqual(cycles, []);
  assert.equal(describeAt(state, readings.at(-1)?.at ?? START).kind, "available");
});

test("doesn't join turning readings that arrive too far apart", () => {
  const turning = { vibration: 60, loudness: -40 };
  const readings = [0, 2, 4, 6].map((minutes) => ({ at: START + minutes * MINUTE_MS, ...turning }));
  const { state } = runDetection(readings);
  assert.equal(state.startedAt, null);
});

test("counts two cycles when the machine rests long enough between them", () => {
  const readings = simulateReadings(START, [
    ...FRONT_LOADER_CYCLE,
    { minutes: 12, ...IDLE },
    ...FRONT_LOADER_CYCLE,
    { minutes: 12, ...IDLE },
  ]);
  assert.equal(runDetection(readings).cycles.length, 2);
});

test("says unknown before any reading, and when the sensor goes silent past its heartbeat", () => {
  assert.deepEqual(describeAt(createDetectionState(), START), {
    kind: "unknown",
    lastReadingAt: null,
  });
  const readings = simulateReadings(START, FRONT_LOADER_CYCLE.slice(0, 2));
  const { state } = runDetection(readings);
  const lastAt = START + 24 * MINUTE_MS;
  assert.equal(describeAt(state, lastAt + 20 * MINUTE_MS).kind, "unknown");
  assert.deepEqual(describeAt(state, lastAt + 60 * MINUTE_MS), {
    kind: "unknown",
    lastReadingAt: lastAt,
  });
});

test("ignores a repeated or out-of-order reading", () => {
  const readings = simulateReadings(START, FRONT_LOADER_CYCLE.slice(0, 1));
  const { state } = runDetection(readings);
  const quiet = { ...IDLE, at: START };
  assert.deepEqual(advanceDetection(state, quiet, DETECTION_SETTINGS), {
    state,
    endedCycle: null,
  });
});

test("waits for another quiet reading after the bridge comes back", () => {
  const readings = simulateReadings(START, FRONT_LOADER_CYCLE.slice(0, 2));
  const { state } = runDetection(readings);
  const lastAt = START + 24 * MINUTE_MS;
  const backAt = lastAt + 25 * MINUTE_MS;
  const first = advanceDetection(state, { ...IDLE, at: backAt }, DETECTION_SETTINGS);
  assert.equal(first.endedCycle, null);
  assert.equal(describeAt(first.state, backAt + 11 * MINUTE_MS).kind, "unknown");

  const heartbeatAt = backAt + 15 * MINUTE_MS;
  const second = advanceDetection(first.state, { ...IDLE, at: heartbeatAt }, DETECTION_SETTINGS);
  assert.deepEqual(second.endedCycle, { startedAt: START + 30_000, endedAt: backAt });
  assert.equal(describeAt(second.state, heartbeatAt).kind, "finished");
});
