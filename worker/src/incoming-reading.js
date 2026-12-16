import { readAccessCode } from "./access.js";
import { openStore } from "./env.js";
import { checkCode } from "./gate.js";
import { readClientAddress } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";
import { MAX_READING_BYTES, parseSensorReading } from "./sensor-reading.js";

/** @type {import("./responses.js").CodeKind} */
const BRIDGE_KEY_KIND = {
  secretName: "BRIDGE_KEY",
  label: "bridge key",
  readmeSection: "Bridge",
  wrongCodeText: "That bridge key isn't right. Check it against the Worker's BRIDGE_KEY secret.",
};

/**
 * A body's JSON, or null when it isn't JSON.
 * @param {string} text
 * @returns {unknown}
 */
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Takes a reading from the bridge, which must send the BRIDGE_KEY.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerReading(request, env, now) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "BRIDGE_KEY",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.BRIDGE_KEY,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") return answerCodeRefusal(access, BRIDGE_KEY_KIND);
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_READING_BYTES) {
    return answerText(`Send one reading of at most ${MAX_READING_BYTES} bytes.`, 413);
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_READING_BYTES) {
    return answerText(`Send one reading of at most ${MAX_READING_BYTES} bytes.`, 413);
  }
  const parsed = parseSensorReading(parseJson(body));
  if (!parsed.ok) return answerText(parsed.problem, 400);
  await store.recordReading(parsed.reading, now);
  return answerText("ok");
}
