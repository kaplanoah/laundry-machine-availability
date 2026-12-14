import { readAccessCode } from "./access.js";
import { openStore } from "./env.js";
import { checkCode } from "./gate.js";
import { readClientAddress } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";

const STATUS_TEXT = "Washer: unknown. The sensor isn't reporting yet.";

/** @type {import("./responses.js").CodeKind} */
const ACCESS_CODE_KIND = {
  secretName: "ACCESS_CODE",
  label: "access code",
  readmeSection: "Setup",
};

/**
 * Answers whether the washer is free, to a client with the household's access code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerStatus(request, env, now) {
  const access = await checkCode({
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ACCESS_CODE,
    address: readClientAddress(request),
    store: openStore(env),
    now,
  });
  if (access !== "allowed") return answerCodeRefusal(access, ACCESS_CODE_KIND);
  return answerText(STATUS_TEXT);
}
