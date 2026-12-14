const MINUTE_MS = 60_000;

/**
 * The numbers detection is tuned by. They're first guesses until real cycles are logged; change
 * them here, and the simulated cycles in tests/detection.test.js show what each change breaks.
 * @typedef {object} DetectionSettings
 * @property {number} vibrationOn Movement, in milli-g with gravity removed, at which the drum is turning.
 * @property {number} loudnessOn Loudness, in dBFS, at which filling or draining can be heard.
 * @property {number} startAfterMs How long the drum must keep turning before a cycle counts as started.
 * @property {number} maxReadingGapMs Readings further apart than this aren't one stretch of turning.
 * @property {number} maxQuietReadingGapMs The idle heartbeat interval plus time for delivery.
 * @property {number} stopAfterMs How long the machine must be still and quiet before a cycle counts as over.
 * @property {number} finishedForMs How long after a cycle the washer may still hold someone's laundry.
 * @property {number} offlineAfterMs With no reading or heartbeat for this long, the status is unknown. The sensor sends a heartbeat every 15 minutes while idle.
 * @property {number} defaultCycleMs The guess at a cycle's length before enough cycles are logged.
 * @property {number} defaultLongCycleMs The guess at a long cycle's length before enough are logged.
 * @property {number} minCycleMs Shorter "cycles" were bumps or tests, so estimates leave them out.
 * @property {number} cyclesToEstimateFrom How many recent cycles an estimate looks at.
 * @property {number} minCyclesToEstimate Fewer logged cycles than this, and the default is used.
 */

/** @type {Readonly<DetectionSettings>} */
export const DETECTION_SETTINGS = Object.freeze({
  vibrationOn: 20,
  loudnessOn: -45,
  startAfterMs: 2 * MINUTE_MS,
  maxReadingGapMs: 90_000,
  maxQuietReadingGapMs: 16 * MINUTE_MS,
  // A front-loader soaks, drains and refills with the drum still; those pauses run a few minutes.
  stopAfterMs: 10 * MINUTE_MS,
  finishedForMs: 30 * MINUTE_MS,
  offlineAfterMs: 60 * MINUTE_MS,
  defaultCycleMs: 60 * MINUTE_MS,
  defaultLongCycleMs: 90 * MINUTE_MS,
  minCycleMs: 15 * MINUTE_MS,
  cyclesToEstimateFrom: 10,
  minCyclesToEstimate: 3,
});
