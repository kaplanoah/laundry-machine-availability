import { MIN_ACCESS_CODE_LENGTH, readAccessCode } from "./access.js";
import { FAILURE_WINDOW_MS } from "./attempts.js";
import { STORE_NAME } from "./env.js";
import { readForm } from "./form.js";
import { checkCode } from "./gate.js";
import { normalizeUsPhoneNumber } from "./phone.js";

/** What each refused admin code check says. */
const REFUSALS = {
  "not-set-up": {
    status: 503,
    text: `This Worker has no ADMIN_CODE of at least ${MIN_ACCESS_CODE_LENGTH} characters yet. See Deleting a number in the README.`,
    headers: {},
  },
  "held-off": {
    status: 429,
    text: "Too many wrong codes. Try again in a few minutes.",
    headers: { "Retry-After": String(FAILURE_WINDOW_MS / 1000) },
  },
  "wrong-code": {
    status: 401,
    text: "Send the admin code as an Authorization: Bearer header.",
    headers: { "WWW-Authenticate": "Bearer" },
  },
};

/**
 * @param {string} text
 * @param {number} [status]
 * @param {Record<string, string>} [headers]
 */
function answerText(text, status = 200, headers = {}) {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

/**
 * Deletes everything kept about a phone number, for the owner to honor a deletion request. Only
 * the owner's ADMIN_CODE opens it, not the household's access code.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerForget(request, env, now) {
  const code = readAccessCode(request.headers.get("Authorization"));
  const access = await checkCode(code, env.ADMIN_CODE, request, env, now);
  if (access !== "allowed") {
    const { status, text, headers } = REFUSALS[access];
    return answerText(text, status, headers);
  }
  const form = await readForm(request);
  const phoneNumber = normalizeUsPhoneNumber(String(form?.get("phone") ?? ""));
  if (phoneNumber === null) {
    return answerText(
      "Send the number to delete as a form field named phone, like 212-555-0123.",
      400,
    );
  }
  const deleted = await env.STORE.getByName(STORE_NAME).forgetPhoneNumber(phoneNumber);
  return answerText(
    deleted === 0
      ? "Nothing was kept for that number."
      : `Deleted ${deleted} record${deleted === 1 ? "" : "s"} for that number. It gets no more replies.`,
  );
}
