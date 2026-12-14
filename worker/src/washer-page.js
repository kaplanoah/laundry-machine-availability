import { openStore, readTimeZone } from "./env.js";
import { checkCode } from "./gate.js";
import { answerPage } from "./html.js";
import { WASHER_SENSOR_ID } from "./machines.js";
import { ACCESS_REFUSALS } from "./page-refusals.js";
import { readClientAddress, readCookie, readForm } from "./request.js";
import {
  SESSION_COOKIE,
  SESSION_LASTS_MS,
  isSessionValid,
  signSession,
  writeSessionCookie,
} from "./session.js";
import { formatClockTime, writeStatusSentence } from "./status-text.js";
import { HOME_SCREEN_HEAD, writeWasherPage, writeWasherSignInPage } from "./washer-pages.js";

const TITLE = "Washing machine";

/** The sign-up form's message for a Worker with no code talks about signing up, so this page has its own. */
const NOT_SET_UP =
  "The washing machine page isn't open yet: this service has no access code. Please try again later.";

/**
 * @param {string | null} error
 * @param {number} [status]
 */
function answerSignIn(error, status = 200) {
  return answerPage(TITLE, writeWasherSignInPage(error), status, { headHtml: HOME_SCREEN_HEAD });
}

/**
 * The washer page: its status for a phone that signed in with the access code, and the sign-in
 * form for one that hasn't. Signing in sets a cookie and sends the phone back to the page, so a
 * reload never posts the code again.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerWasherPage(request, env, now) {
  const accessCode = env.ACCESS_CODE ?? "";
  if (request.method === "POST") {
    const form = await readForm(request);
    const access = await checkCode({
      codeName: "ACCESS_CODE",
      code: form === null ? null : String(form.get("code") ?? ""),
      expectedCode: env.ACCESS_CODE,
      address: readClientAddress(request),
      store: openStore(env),
      now,
    });
    if (access !== "allowed") {
      const refusal = ACCESS_REFUSALS[access];
      const message = access === "not-set-up" ? NOT_SET_UP : (refusal.errors.code ?? null);
      return answerSignIn(message, refusal.status);
    }
    const serverSecret = await openStore(env).readSessionSecret();
    const session = await signSession({ serverSecret, accessCode }, now + SESSION_LASTS_MS);
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/washing-machine",
        "Set-Cookie": writeSessionCookie(session),
        "Cache-Control": "no-store",
      },
    });
  }
  const store = openStore(env);
  const session = readCookie(request, SESSION_COOKIE);
  if (
    accessCode === "" ||
    session === null ||
    !(await isSessionValid(
      session,
      { serverSecret: await store.readSessionSecret(), accessCode },
      now,
    ))
  ) {
    return answerSignIn(null);
  }
  const status = await store.readMachineStatus(WASHER_SENSOR_ID, now);
  const timeZone = readTimeZone(env);
  const body = writeWasherPage(
    writeStatusSentence(status, now, timeZone),
    formatClockTime(now, timeZone),
  );
  return answerPage(TITLE, body, 200, { headHtml: HOME_SCREEN_HEAD });
}
