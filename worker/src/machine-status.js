/**
 * What the service can say about the washer right now.
 * @typedef {{ kind: "unknown", lastReadingAt: number | null }
 *   | { kind: "running", startedAt: number, expectedEndAt: number, longEndAt: number, runningLong: boolean }
 *   | { kind: "finished", endedAt: number }
 *   | { kind: "available" }} MachineStatus
 */

/**
 * Describes the washer at a moment. A cycle past its usual length keeps its usual end, marked
 * runningLong, so a reply can say it's taking longer than usual instead of naming a time already
 * gone or inventing a later one. A sensor that has gone quiet past its heartbeat makes the
 * status unknown rather than available, so nobody walks down to a machine the service can't see.
 * @param {import("./detection.js").DetectionState} state
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @param {import("./cycle-length.js").CycleLengths} cycleLengths From estimateCycleLengths.
 * @returns {MachineStatus}
 */
export function describeMachine(state, now, settings, cycleLengths) {
  const maxAge = state.startedAt === null ? settings.offlineAfterMs : settings.maxReadingGapMs;
  if (state.lastReadingAt === null || now - state.lastReadingAt >= maxAge) {
    return { kind: "unknown", lastReadingAt: state.lastReadingAt };
  }
  if (state.startedAt !== null) {
    const expectedEndAt = state.startedAt + cycleLengths.usualMs;
    return {
      kind: "running",
      startedAt: state.startedAt,
      expectedEndAt,
      longEndAt: state.startedAt + cycleLengths.longMs,
      runningLong: now >= expectedEndAt,
    };
  }
  if (state.lastCycle !== null && now - state.lastCycle.endedAt < settings.finishedForMs) {
    return { kind: "finished", endedAt: state.lastCycle.endedAt };
  }
  return { kind: "available" };
}
