import { readAccessCode } from "./access.js";
import { openStore, readTimeZone } from "./env.js";
import { checkCode } from "./gate.js";
import { WASHER_SENSOR_ID } from "./machines.js";
import { readClientAddress } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";
import { readPhraser } from "./claude-phrasing.js";
import { phraseStatus } from "./phrase-status.js";
import { isSiriCodeKnown } from "./siri-codes.js";

/** @type {import("./responses.js").CodeKind} */
const ACCESS_CODE_KIND = {
  secretName: "ACCESS_CODE",
  label: "access code",
  readmeSection: "Setup",
  wrongCodeText:
    "That code isn't right. A Siri setup code stops working when the same phone number signs up again. Sign up again and paste the new code into the shortcut.",
};

/**
 * Answers whether the washing machine is available, to a client with the household's access code
 * or someone's own Siri setup code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @param {typeof fetch} fetcher Reaches the Claude API; tests pass a fake.
 */
export async function answerStatus(request, env, now, fetcher) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ACCESS_CODE",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ACCESS_CODE,
    address: readClientAddress(request),
    store,
    now,
    isPersonalCode: (code) => isSiriCodeKnown(store, code),
  });
  if (access !== "allowed") return answerCodeRefusal(access, ACCESS_CODE_KIND);
  const status = await store.readMachineStatus(WASHER_SENSOR_ID, now);
  const voice = { now, timeZone: readTimeZone(env), phrase: readPhraser(env, fetcher) };
  return answerText(await phraseStatus(status, null, voice));
}
