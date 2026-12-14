import test from "node:test";
import assert from "node:assert/strict";
import { parseSensorReading } from "../worker/src/sensor-reading.js";
import { createSensorReading } from "./sensor-reading-fixture.js";

const READING = createSensorReading();

test("accepts a reading with every field in range", () => {
  assert.deepEqual(parseSensorReading(READING), { ok: true, reading: READING });
  const lowest = createSensorReading({
    sensor: "w-1",
    vibration: 0,
    loudness: -120,
    light: 0,
    battery: 0,
    bandMeans: Array(8).fill(-120),
    bandPeaks: Array(8).fill(-120),
    bandSpreads: Array(8).fill(0),
    tone: 0,
  });
  assert.equal(parseSensorReading(lowest).ok, true);
  const highest = createSensorReading({
    vibration: 16_000,
    loudness: 0,
    light: 200_000,
    battery: 5,
    bandMeans: Array(8).fill(0),
    bandPeaks: Array(8).fill(0),
    bandSpreads: Array(8).fill(63.75),
    tone: 8000,
  });
  assert.equal(parseSensorReading(highest).ok, true);
  for (const stage of ["idle", "water", "tumbling", "spinning"]) {
    assert.equal(parseSensorReading(createSensorReading({ stage })).ok, true, stage);
  }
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
    ["tone", -1],
    ["tone", 8001],
    ["tone", undefined],
  ];
  for (const [name, measurement] of cases) {
    const parsed = parseSensorReading({ ...READING, [name]: measurement });
    assert.equal(parsed.ok, false, `${name} ${String(measurement)}`);
    if (!parsed.ok) assert.match(parsed.problem, new RegExp(`^Set ${name} to a number`));
  }
});

test("refuses a sound band list that is missing, the wrong length, or out of range", () => {
  /** @type {[string, unknown][]} */
  const cases = [
    ["bandMeans", undefined],
    ["bandMeans", -50],
    ["bandMeans", Array(7).fill(-50)],
    ["bandMeans", Array(9).fill(-50)],
    ["bandMeans", [...Array(7).fill(-50), 0.5]],
    ["bandPeaks", [...Array(7).fill(-50), -120.5]],
    ["bandPeaks", [...Array(7).fill(-50), "-50"]],
    ["bandSpreads", [...Array(7).fill(1), -0.25]],
    ["bandSpreads", [...Array(7).fill(1), 64]],
  ];
  for (const [name, levels] of cases) {
    const parsed = parseSensorReading({ ...READING, [name]: levels });
    assert.equal(parsed.ok, false, `${name} ${JSON.stringify(levels)}`);
    if (!parsed.ok) assert.match(parsed.problem, new RegExp(`^Set ${name} to a list of 8 numbers`));
  }
});

test("refuses a stage the sensor doesn't guess", () => {
  for (const stage of [undefined, "", "Idle", "drying", 1]) {
    assert.deepEqual(parseSensorReading({ ...READING, stage }), {
      ok: false,
      problem: "Set stage to one of: idle, water, tumbling, spinning.",
    });
  }
});

test("accepts the JSON the bridge writes, as firmware/tests/core_tests.cpp expects it", () => {
  const fromBridge =
    '{"sensor":"washer","vibration":425,"loudness":-38.5,"light":120.5,"battery":3.912,' +
    '"bandMeans":[-41.0,-38.5,-45.5,-50.0,-62.0,-73.5,-90.5,-120.0],' +
    '"bandPeaks":[-30.0,-30.0,-30.0,-30.0,-30.0,-30.0,-30.0,0.0],' +
    '"bandSpreads":[0.00,0.25,0.50,1.00,2.00,4.00,8.00,63.75],' +
    '"tone":94,"stage":"tumbling"}';
  assert.equal(parseSensorReading(JSON.parse(fromBridge)).ok, true);
});
