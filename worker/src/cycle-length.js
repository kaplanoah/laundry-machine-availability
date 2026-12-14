/** @param {number[]} values Sorted, and at least one. */
function findMedian(values) {
  const middle = Math.floor(values.length / 2);
  if (values.length % 2 === 1) return values[middle];
  return Math.round((values[middle - 1] + values[middle]) / 2);
}

/**
 * How long a cycle usually takes: the median of recent real cycles, so one long or cut-short
 * cycle doesn't swing it, or the default until enough are logged.
 * @param {import("./detection.js").Cycle[]} cycles Oldest first.
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
export function estimateCycleLength(cycles, settings) {
  const lengths = cycles
    .map((cycle) => cycle.endedAt - cycle.startedAt)
    .filter((length) => length >= settings.minCycleMs)
    .slice(-settings.cyclesToEstimateFrom)
    .sort((first, second) => first - second);
  if (lengths.length < settings.minCyclesToEstimate) return settings.defaultCycleMs;
  return findMedian(lengths);
}
