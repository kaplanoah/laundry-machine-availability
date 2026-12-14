/**
 * One summary from the sensor. The sensor sends one every 30 seconds while the machine moves or
 * makes noise, and a heartbeat with the same fields while it's idle.
 * @typedef {object} Reading
 * @property {number} at When the summary ended, in milliseconds since the epoch.
 * @property {number} vibration Average movement, in milli-g with gravity removed.
 * @property {number} loudness Average loudness, in dBFS.
 */

/**
 * @typedef {object} Cycle
 * @property {number} startedAt
 * @property {number} endedAt
 */

/**
 * What detection remembers between readings.
 * @typedef {object} DetectionState
 * @property {number | null} lastReadingAt
 * @property {number | null} turningSince Start of a stretch of turning that isn't a cycle yet.
 * @property {number | null} startedAt When the running cycle started, or null when none runs.
 * @property {number | null} lastActiveAt The last reading that showed the running cycle going.
 * @property {Cycle | null} lastCycle
 */

/**
 * What a cycle-ending step returns: the new state, and the cycle that just ended, if one did.
 * @typedef {object} DetectionStep
 * @property {DetectionState} state
 * @property {Cycle | null} endedCycle
 */

/** @returns {DetectionState} */
export function createDetectionState() {
  return {
    lastReadingAt: null,
    turningSince: null,
    startedAt: null,
    lastActiveAt: null,
    lastCycle: null,
  };
}

/**
 * @param {Reading} reading
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
function isDrumTurning(reading, settings) {
  return reading.vibration >= settings.vibrationOn;
}

/**
 * Ends the running cycle once the machine has been still and quiet long enough, whether quiet
 * readings came in or none did.
 * @param {DetectionState} state
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {DetectionStep}
 */
export function settleDetection(state, now, settings) {
  if (state.startedAt === null || state.lastActiveAt === null) {
    return { state, endedCycle: null };
  }
  if (now - state.lastActiveAt < settings.stopAfterMs) return { state, endedCycle: null };
  const endedCycle = { startedAt: state.startedAt, endedAt: state.lastActiveAt };
  return {
    state: { ...state, startedAt: null, lastActiveAt: null, lastCycle: endedCycle },
    endedCycle,
  };
}

/**
 * Applies one reading to a settled state. Only drum movement starts a cycle, since people and
 * other machines make noise too; once a cycle runs, sound alone keeps it going through filling and
 * draining, when the drum is still.
 * @param {DetectionState} state
 * @param {Reading} reading
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {DetectionState}
 */
function applyReading(state, reading, settings) {
  const turning = isDrumTurning(reading, settings);
  const seen = { ...state, lastReadingAt: reading.at };
  if (state.startedAt !== null) {
    const going = turning || reading.loudness >= settings.loudnessOn;
    return going ? { ...seen, lastActiveAt: reading.at } : seen;
  }
  if (!turning) return { ...seen, turningSince: null };
  const continues =
    state.turningSince !== null &&
    state.lastReadingAt !== null &&
    reading.at - state.lastReadingAt <= settings.maxReadingGapMs;
  const turningSince = continues ? /** @type {number} */ (state.turningSince) : reading.at;
  if (reading.at - turningSince < settings.startAfterMs) return { ...seen, turningSince };
  return { ...seen, turningSince: null, startedAt: turningSince, lastActiveAt: reading.at };
}

/**
 * Moves detection forward by one reading. A reading no newer than the last one is a repeat or
 * arrived out of order, so it changes nothing.
 * @param {DetectionState} state
 * @param {Reading} reading
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {DetectionStep}
 */
export function advanceDetection(state, reading, settings) {
  if (state.lastReadingAt !== null && reading.at <= state.lastReadingAt) {
    return { state, endedCycle: null };
  }
  const settled = settleDetection(state, reading.at, settings);
  return {
    state: applyReading(settled.state, reading, settings),
    endedCycle: settled.endedCycle,
  };
}
