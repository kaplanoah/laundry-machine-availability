import test from "node:test";
import assert from "node:assert/strict";
import { estimateCycleLengths } from "../worker/src/cycle-length.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";

const MINUTE_MS = 60_000;

/** @param {number[]} minutes */
function createCycles(minutes) {
  return minutes.map((length, index) => ({
    startedAt: index * 1000 * MINUTE_MS,
    endedAt: index * 1000 * MINUTE_MS + length * MINUTE_MS,
  }));
}

/**
 * @param {number} usualMinutes
 * @param {number} longMinutes
 */
function createLengths(usualMinutes, longMinutes) {
  return { usualMs: usualMinutes * MINUTE_MS, longMs: longMinutes * MINUTE_MS };
}

test("uses the defaults until enough real cycles are logged", () => {
  assert.deepEqual(
    estimateCycleLengths(createCycles([50, 70]), DETECTION_SETTINGS),
    createLengths(60, 90),
  );
});

test("takes the median as usual, so one odd cycle doesn't swing it, and the longest as long", () => {
  assert.deepEqual(
    estimateCycleLengths(createCycles([50, 52, 120]), DETECTION_SETTINGS),
    createLengths(52, 120),
  );
  assert.deepEqual(
    estimateCycleLengths(createCycles([50, 52, 54, 120]), DETECTION_SETTINGS),
    createLengths(53, 120),
  );
});

test("leaves out cycles too short to be real", () => {
  assert.deepEqual(
    estimateCycleLengths(createCycles([5, 50, 2, 52, 54]), DETECTION_SETTINGS),
    createLengths(52, 54),
  );
});

test("looks only at the most recent cycles", () => {
  const old = Array(10).fill(90);
  const recent = Array(10).fill(45);
  assert.deepEqual(
    estimateCycleLengths(createCycles([...old, ...recent]), DETECTION_SETTINGS),
    createLengths(45, 45),
  );
});
