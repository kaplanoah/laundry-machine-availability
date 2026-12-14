/** The sensor's own guess at what the washer is doing, from `firmware/core/src/stage_guess.h`. */
const STAGES = /** @type {const} */ (["idle", "water", "tumbling", "spinning"]);

/** How many frequency bands the sensor splits sound into, lowest first. */
const SOUND_BAND_COUNT = 8;

/**
 * One 30-second summary as the bridge forwards it: only the numbers detection needs, plus battery
 * voltage, the sensor's own stage guess, and which sensor sent it. Nothing else may leave the
 * sensor's chip.
 * @typedef {object} SensorReading
 * @property {string} sensor The sensor's id, like "washer".
 * @property {number} vibration Average movement, in milli-g with gravity removed.
 * @property {number} loudness Average loudness, in dBFS.
 * @property {number} light Room light, in lux.
 * @property {number} battery Battery voltage, in volts.
 * @property {number[]} bandMeans Each sound band's average level, in dBFS.
 * @property {number[]} bandPeaks Each sound band's loudest 64 ms, in dBFS.
 * @property {number[]} bandSpreads How much each band's level moved, as a standard deviation in dB.
 * @property {number} tone The strongest tone's frequency, in Hz, or 0 when there was no sound.
 * @property {typeof STAGES[number]} stage The sensor's guess at the washer's stage.
 */

/** The longest body a reading needs; anything bigger isn't one. */
export const MAX_READING_BYTES = 1024;

const SENSOR_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

/**
 * Each measurement's name and the range its sensor can report, so a garbled packet is refused
 * rather than stored. The ranges are the parts' own limits: the LIS3DH reads up to 16 g, the
 * VEML7700 up to about 120,000 lux, and a LiPo cell stays under 5 volts.
 * @type {[keyof SensorReading, number, number][]}
 */
const MEASUREMENT_RANGES = [
  ["vibration", 0, 16_000],
  ["loudness", -120, 0],
  ["light", 0, 200_000],
  ["battery", 0, 5],
  ["tone", 0, 8000],
];

/**
 * Each sound band list's name and range. Levels run from -120 dBFS to full scale; a spread is
 * sent in quarter-dB steps up to 63.75 dB.
 * @type {[keyof SensorReading, number, number][]}
 */
const BAND_RANGES = [
  ["bandMeans", -120, 0],
  ["bandPeaks", -120, 0],
  ["bandSpreads", 0, 63.75],
];

const FIELD_NAMES = new Set([
  "sensor",
  "stage",
  ...MEASUREMENT_RANGES.map(([name]) => name),
  ...BAND_RANGES.map(([name]) => name),
]);

/**
 * @param {unknown} value
 * @param {number} lowest
 * @param {number} highest
 */
function isNumberInRange(value, lowest, highest) {
  return typeof value === "number" && value >= lowest && value <= highest;
}

/**
 * @typedef {{ ok: true, reading: SensorReading } | { ok: false, problem: string }} ParsedReading
 */

/**
 * Checks a reading the bridge sent, field by field, and says plainly what's wrong with it.
 * @param {unknown} value The parsed JSON body.
 * @returns {ParsedReading}
 */
export function parseSensorReading(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, problem: "Send the reading as a JSON object." };
  }
  const fields = /** @type {Record<string, unknown>} */ (value);
  const extra = Object.keys(fields).filter((name) => !FIELD_NAMES.has(name));
  if (extra.length > 0) {
    return { ok: false, problem: `Remove the fields a reading doesn't have: ${extra.join(", ")}.` };
  }
  if (typeof fields.sensor !== "string" || !SENSOR_ID_PATTERN.test(fields.sensor)) {
    return {
      ok: false,
      problem: "Set sensor to the sensor's id: 1 to 32 lowercase letters, digits or dashes.",
    };
  }
  for (const [name, lowest, highest] of MEASUREMENT_RANGES) {
    if (!isNumberInRange(fields[name], lowest, highest)) {
      return { ok: false, problem: `Set ${name} to a number from ${lowest} to ${highest}.` };
    }
  }
  for (const [name, lowest, highest] of BAND_RANGES) {
    const levels = fields[name];
    const fits =
      Array.isArray(levels) &&
      levels.length === SOUND_BAND_COUNT &&
      levels.every((level) => isNumberInRange(level, lowest, highest));
    if (!fits) {
      return {
        ok: false,
        problem: `Set ${name} to a list of ${SOUND_BAND_COUNT} numbers from ${lowest} to ${highest}.`,
      };
    }
  }
  if (!STAGES.includes(/** @type {never} */ (fields.stage))) {
    return { ok: false, problem: `Set stage to one of: ${STAGES.join(", ")}.` };
  }
  return { ok: true, reading: /** @type {SensorReading} */ (fields) };
}
