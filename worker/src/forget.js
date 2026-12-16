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
 * Deletes everything kept about a phone number, for the owner to honor a deletion request. Only
 * the owner's ADMIN_CODE opens it, not the household's access code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerForget(request, env, now) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ADMIN_CODE",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ADMIN_CODE,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") return answerCodeRefusal(access, ADMIN_CODE_KIND);
  const form = await readForm(request);
  const phoneNumber = normalizeUsPhoneNumber(String(form?.get("phone") ?? ""));
  if (phoneNumber === null) {
    return answerText(
      "Send the number to delete as a form field named phone, like 212-555-0123.",
      400,
    );
  }
  return answerText(writeForgetResult(await store.forgetPhoneNumber(phoneNumber)));
}
