import { readAccessCode } from "./access.js";
import { openStore } from "./env.js";
import { checkCode } from "./gate.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { readClientAddress, readForm } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";

/** @type {import("./responses.js").CodeKind} */
const ADMIN_CODE_KIND = {
  secretName: "ADMIN_CODE",
  label: "admin code",
  readmeSection: "Deleting a number",
  wrongCodeText: "That admin code isn't right. Check it against the Worker's ADMIN_CODE secret.",
};

/**
 * What the owner is told after a deletion.
 * @param {number} deleted How many records were deleted.
 */
export function writeForgetResult(deleted) {
  if (deleted === 0) return "Nothing was kept for that number.";
  return `Deleted ${deleted} record${deleted === 1 ? "" : "s"} for that number. It gets no more replies.`;
}

/**
 * What the owner is told after resetting a number's Siri setup codes.
 * @param {number} reset How many codes were turned off.
 */
export function writeSiriResetResult(reset) {
  if (reset === 0) return "That number has no Siri setup codes.";
  return `Turned off ${reset} Siri setup code${reset === 1 ? "" : "s"} for that number. Sign up again for a new one. Texts are unchanged.`;
}

/**
 * Checks the owner's ADMIN_CODE and reads the number an admin request is about.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @returns {Promise<{ refusal: Response } | { refusal: null, store: import("./env.js").Store, phoneNumber: string }>}
 */
async function readAdminRequest(request, env, now) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ADMIN_CODE",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ADMIN_CODE,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") return { refusal: answerCodeRefusal(access, ADMIN_CODE_KIND) };
  const form = await readForm(request);
  const phoneNumber = normalizeUsPhoneNumber(String(form?.get("phone") ?? ""));
  if (phoneNumber === null) {
    return {
      refusal: answerText("Send the number as a form field named phone, like 212-555-0123.", 400),
    };
  }
  return { refusal: null, store, phoneNumber };
}

/**
 * Deletes everything kept about a phone number, for the owner to honor a deletion request. Only
 * the owner's ADMIN_CODE opens it, not the household's access code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerForget(request, env, now) {
  const admin = await readAdminRequest(request, env, now);
  if (admin.refusal) return admin.refusal;
  return answerText(writeForgetResult(await admin.store.forgetPhoneNumber(admin.phoneNumber)));
}

/**
 * Turns off all of a number's Siri setup codes, for a code that leaked, and leaves its sign-up and
 * texts as they are. Only the owner's ADMIN_CODE opens it.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerSiriReset(request, env, now) {
  const admin = await readAdminRequest(request, env, now);
  if (admin.refusal) return admin.refusal;
  return answerText(writeSiriResetResult(await admin.store.forgetSiriCodes(admin.phoneNumber)));
}
