/** The sound and stage fields of a reading from a quiet room, as the bridge sends them. */
export const QUIET_SOUND = {
  bandMeans: [-80, -82.5, -85, -88, -90, -92.5, -95, -100],
  bandPeaks: [-70, -72.5, -75, -78, -80, -82.5, -85, -90],
  bandSpreads: [1.25, 1, 1, 0.75, 0.75, 0.5, 0.5, 0.25],
  tone: 93.75,
  stage: "idle",
};

/**
 * A whole reading as the bridge sends it, with any fields replaced.
 * @param {Record<string, unknown>} [fields]
 * @returns {import("../worker/src/sensor-reading.js").SensorReading}
 */
export function createSensorReading(fields = {}) {
  return /** @type {import("../worker/src/sensor-reading.js").SensorReading} */ ({
    sensor: "washer",
    vibration: 42.5,
    loudness: -38,
    light: 120,
    battery: 3.9,
    ...QUIET_SOUND,
    ...fields,
  });
}
