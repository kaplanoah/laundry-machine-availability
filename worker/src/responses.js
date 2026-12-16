import { MIN_ACCESS_CODE_LENGTH } from "./access.js";
import { FAILURE_WINDOW_MS } from "./attempts.js";

/** Every answer is about this moment, so nothing on the way may keep a copy. */
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * @param {string} text
 * @param {number} [status]
 * @param {Record<string, string>} [headers]
 */
export function answerText(text, status = 200, headers = {}) {
  return new Response(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE, ...headers },
  });
}

/**
 * @param {unknown} body
 * @param {number} [status]
 */
export function answerJson(body, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

/** @param {string} twiml */
export function answerTwiml(twiml) {
  return new Response(twiml, {
    headers: { "Content-Type": "text/xml; charset=utf-8", ...NO_STORE },
  });
}

/**
 * Which code an endpoint takes, so a refusal can name it and say where to set it up.
 * @typedef {object} CodeKind
 * @property {string} secretName The Worker secret that holds it, like ACCESS_CODE.
 * @property {string} label What people call it, like "access code".
 * @property {string} readmeSection The README section that explains setting it.
 * @property {string} wrongCodeText What to say when a code was sent but isn't right, with how to
 *   fix it, so it isn't mistaken for a missing one.
 */

/**
 * What a refused code check tells a client of a plain-text endpoint.
 * @param {Exclude<import("./gate.js").AccessOutcome, "allowed">} outcome
 * @param {CodeKind} kind
 */
export function answerCodeRefusal(outcome, kind) {
  if (outcome === "not-set-up") {
    return answerText(
      `This Worker has no ${kind.secretName} of at least ${MIN_ACCESS_CODE_LENGTH} characters yet. See ${kind.readmeSection} in the README.`,
      503,
    );
  }
  if (outcome === "held-off") {
    return answerText(`Too many wrong ${kind.label}s. Try again in a few minutes.`, 429, {
      "Retry-After": String(FAILURE_WINDOW_MS / 1000),
    });
  }
  const text =
    outcome === "no-code"
      ? `Send the ${kind.label} as an Authorization: Bearer header.`
      : kind.wrongCodeText;
  return answerText(text, 401, { "WWW-Authenticate": "Bearer" });
}
