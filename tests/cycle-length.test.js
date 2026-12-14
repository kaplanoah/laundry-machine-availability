import test from "node:test";
import assert from "node:assert/strict";
import { estimateCycleLength } from "../worker/src/cycle-length.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";

const MINUTE_MS = 60_000;

/** @param {number[]} minutes */
function createCycles(minutes) {
  return minutes.map((length, index) => ({
    startedAt: index * 1000 * MINUTE_MS,
    endedAt: index * 1000 * MINUTE_MS + length * MINUTE_MS,
  }));
}

test("uses the default until enough real cycles are logged", () => {
  assert.equal(estimateCycleLength(createCycles([50, 70]), DETECTION_SETTINGS), 60 * MINUTE_MS);
});

test("takes the median of recent cycles, so one odd cycle doesn't swing it", () => {
  assert.equal(
    estimateCycleLength(createCycles([50, 52, 120]), DETECTION_SETTINGS),
    52 * MINUTE_MS,
  );
  assert.equal(
    estimateCycleLength(createCycles([50, 52, 54, 120]), DETECTION_SETTINGS),
    53 * MINUTE_MS,
  );
});

test("leaves out cycles too short to be real", () => {
  assert.equal(
    estimateCycleLength(createCycles([5, 50, 2, 52, 54]), DETECTION_SETTINGS),
    52 * MINUTE_MS,
  );
});

test("looks only at the most recent cycles", () => {
  const old = Array(10).fill(90);
  const recent = Array(10).fill(45);
  assert.equal(
    estimateCycleLength(createCycles([...old, ...recent]), DETECTION_SETTINGS),
    45 * MINUTE_MS,
  );
});
