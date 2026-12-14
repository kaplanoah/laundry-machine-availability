const READING_INTERVAL_MS = 30_000;

/**
 * A stretch of a cycle, or of an idle room, as the sensor would summarize it.
 * @typedef {object} Phase
 * @property {number} minutes
 * @property {number} vibration
 * @property {number} loudness
 */

/** An empty laundry room: still and near the microphone's floor. */
export const IDLE = { vibration: 2, loudness: -70 };

/**
 * A front-loader's normal cycle, including the soak where the drum stops and the room goes quiet
 * for minutes, and drains that can be heard but not felt.
 * @type {Phase[]}
 */
export const FRONT_LOADER_CYCLE = [
  { minutes: 4, vibration: 30, loudness: -40 },
  { minutes: 20, vibration: 45, loudness: -42 },
  { minutes: 8, vibration: 3, loudness: -65 },
  { minutes: 2, vibration: 5, loudness: -38 },
  { minutes: 10, vibration: 40, loudness: -42 },
  { minutes: 2, vibration: 5, loudness: -38 },
  { minutes: 8, vibration: 150, loudness: -30 },
];

/**
 * The readings a sensor sends through some phases, one every 30 seconds from `startAt`.
 * @param {number} startAt
 * @param {Phase[]} phases
 * @returns {import("../worker/src/detection.js").Reading[]}
 */
export function simulateReadings(startAt, phases) {
  const readings = [];
  let at = startAt;
  for (const { minutes, vibration, loudness } of phases) {
    for (let index = 0; index < minutes * 2; index += 1) {
      at += READING_INTERVAL_MS;
      readings.push({ at, vibration, loudness });
    }
  }
  return readings;
}
