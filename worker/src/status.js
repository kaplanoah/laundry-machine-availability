import { readAccessCode } from "./access.js";
import { openStore, readTimeZone } from "./env.js";
import { checkCode } from "./gate.js";
import { WASHER_SENSOR_ID } from "./machines.js";
import { readClientAddress } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";
import { writeStatusSentence } from "./status-text.js";

/** @type {import("./responses.js").CodeKind} */
export const ACCESS_CODE_KIND = {
  secretName: "ACCESS_CODE",
  label: "access code",
  readmeSection: "Setup",
};

/**
 * Answers whether the washing machine is available, to a client with the household's access code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerStatus(request, env, now) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ACCESS_CODE",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ACCESS_CODE,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") return answerCodeRefusal(access, ACCESS_CODE_KIND);
  const status = await store.readMachineStatus(WASHER_SENSOR_ID, now);
  return answerText(writeStatusSentence(status, now, readTimeZone(env)));
}
