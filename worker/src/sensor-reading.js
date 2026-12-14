/**
 * One 30-second summary as the bridge forwards it: only the numbers detection needs, plus battery
 * voltage and which sensor sent it. Nothing else may leave the sensor's chip.
 * @typedef {object} SensorReading
 * @property {string} sensor The sensor's id, like "washer".
 * @property {number} vibration Average movement, in milli-g with gravity removed.
 * @property {number} loudness Average loudness, in dBFS.
 * @property {number} light Room light, in lux.
 * @property {number} battery Battery voltage, in volts.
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
];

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
  const extra = Object.keys(fields).filter(
    (name) => name !== "sensor" && !MEASUREMENT_RANGES.some(([field]) => field === name),
  );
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
    const measurement = fields[name];
    if (typeof measurement !== "number" || !(measurement >= lowest && measurement <= highest)) {
      return { ok: false, problem: `Set ${name} to a number from ${lowest} to ${highest}.` };
    }
  }
  return { ok: true, reading: /** @type {SensorReading} */ (fields) };
}
