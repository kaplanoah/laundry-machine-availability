import { settleDetection } from "./detection.js";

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
  if (state.lastReadingAt === null || now - state.lastReadingAt >= settings.offlineAfterMs) {
    return { kind: "unknown", lastReadingAt: state.lastReadingAt };
  }
  const settled = settleDetection(state, now, settings).state;
  if (settled.startedAt !== null) {
    const expectedEndAt = settled.startedAt + cycleLengths.usualMs;
    return {
      kind: "running",
      startedAt: settled.startedAt,
      expectedEndAt,
      longEndAt: settled.startedAt + cycleLengths.longMs,
      runningLong: now >= expectedEndAt,
    };
  }
  if (settled.lastCycle !== null && now - settled.lastCycle.endedAt < settings.finishedForMs) {
    return { kind: "finished", endedAt: settled.lastCycle.endedAt };
  }
  return { kind: "available" };
}
