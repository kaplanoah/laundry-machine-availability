import { openStore } from "./env.js";
import { answerJson } from "./responses.js";

/**
 * Answers an uptime monitor without a code: that the Worker and its store answer, and whether each
 * sensor is reporting and how its battery is. It names no time and no reading, so it says nothing
 * of when the washing machine runs.
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerHealth(env, now) {
  const sensors = await openStore(env).readSensorSummaries(now);
  return answerJson({ ok: true, sensors });
}
