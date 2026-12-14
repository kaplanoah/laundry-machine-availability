import test from "node:test";
import assert from "node:assert/strict";
import { parseSensorReading } from "../worker/src/sensor-reading.js";

const READING = { sensor: "washer", vibration: 42.5, loudness: -38, light: 120, battery: 3.9 };

test("accepts a reading with every field in range", () => {
  assert.deepEqual(parseSensorReading(READING), { ok: true, reading: READING });
  const edges = { sensor: "w-1", vibration: 0, loudness: -120, light: 200_000, battery: 5 };
  assert.equal(parseSensorReading(edges).ok, true);
});

test("refuses a body that isn't a JSON object", () => {
  for (const value of [null, "washer", 3, [READING]]) {
    assert.deepEqual(parseSensorReading(value), {
      ok: false,
      problem: "Send the reading as a JSON object.",
    });
  }
});

test("refuses fields a reading doesn't have, so nothing else can be stored", () => {
  assert.deepEqual(parseSensorReading({ ...READING, audio: "..." }), {
    ok: false,
    problem: "Remove the fields a reading doesn't have: audio.",
  });
});

test("refuses a missing or malformed sensor id", () => {
  for (const sensor of [undefined, "", "Washer", "washer 1", "w".repeat(33), 7]) {
    const parsed = parseSensorReading({ ...READING, sensor });
    assert.equal(parsed.ok, false, String(sensor));
  }
});

test("refuses a measurement that is missing, not a number, or out of its sensor's range", () => {
  /** @type {[string, unknown][]} */
  const cases = [
    ["vibration", -1],
    ["vibration", 16_001],
    ["loudness", 1],
    ["loudness", -121],
    ["light", -1],
    ["light", 200_001],
    ["battery", 5.1],
    ["battery", "3.9"],
    ["battery", Number.NaN],
    ["battery", undefined],
  ];
  for (const [name, measurement] of cases) {
    const parsed = parseSensorReading({ ...READING, [name]: measurement });
    assert.equal(parsed.ok, false, `${name} ${String(measurement)}`);
    if (!parsed.ok) assert.match(parsed.problem, new RegExp(`^Set ${name} to a number`));
  }
});
