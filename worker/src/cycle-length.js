/** @param {number[]} values Sorted, and at least one. */
function findMedian(values) {
  const middle = Math.floor(values.length / 2);
  if (values.length % 2 === 1) return values[middle];
  return Math.round((values[middle - 1] + values[middle]) / 2);
}

/**
 * How long a cycle takes: usually, and at most.
 * @typedef {object} CycleLengths
 * @property {number} usualMs
 * @property {number} longMs
 */

/**
 * How long cycles take, from recent real ones: the median for a usual cycle, so one long or
 * cut-short cycle doesn't swing it, and the longest for a long one. Until enough are logged, the
 * defaults.
 * @param {import("./detection.js").Cycle[]} cycles Oldest first.
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {CycleLengths}
 */
export function estimateCycleLengths(cycles, settings) {
  const lengths = cycles
    .map((cycle) => cycle.endedAt - cycle.startedAt)
    .filter((length) => length >= settings.minCycleMs)
    .slice(-settings.cyclesToEstimateFrom)
    .sort((first, second) => first - second);
  if (lengths.length < settings.minCyclesToEstimate) {
    return { usualMs: settings.defaultCycleMs, longMs: settings.defaultLongCycleMs };
  }
  return { usualMs: findMedian(lengths), longMs: lengths[lengths.length - 1] };
}
