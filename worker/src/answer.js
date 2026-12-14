import { MIN_ACCESS_CODE_LENGTH, readAccessCode } from "./access.js";
import { FAILURE_WINDOW_MS } from "./attempts.js";
import { checkAccessCode } from "./gate.js";
import { answerForget } from "./forget.js";
import { answerPage } from "./html.js";
import { answerIncomingText } from "./incoming-text.js";
import { writeHomePage, writePrivacyPage, writeTermsPage } from "./pages.js";
import { answerSignUp } from "./sign-up.js";

/** Every answer is about this moment, so nothing on the way may keep a copy. */
const NO_STORE = { "Cache-Control": "no-store" };

const STATUS_TEXT = "Washer: unknown. The sensor isn't reporting yet.";

/** What each refused access check says to a client of /status. */
const STATUS_REFUSALS = {
  "not-set-up": {
    status: 503,
    text: `This Worker has no ACCESS_CODE of at least ${MIN_ACCESS_CODE_LENGTH} characters yet. See Setup in the README.`,
    headers: {},
  },
  "held-off": {
    status: 429,
    text: "Too many wrong access codes. Try again in a few minutes.",
    headers: { "Retry-After": String(FAILURE_WINDOW_MS / 1000) },
  },
  "wrong-code": {
    status: 401,
    text: "Send the access code as an Authorization: Bearer header.",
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
    headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE, ...headers },
  });
}

/**
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
async function answerStatus(request, env, now) {
  const code = readAccessCode(request.headers.get("Authorization"));
  const access = await checkAccessCode(code, request, env, now);
  if (access === "allowed") return answerText(STATUS_TEXT);
  const { status, text, headers } = STATUS_REFUSALS[access];
  return answerText(text, status, headers);
}

/**
 * Who runs this copy, or null when its owner hasn't set it on the Worker yet.
 * @param {import("./env.js").Env} env
 * @returns {import("./pages.js").Site | null}
 */
function readSite(env) {
  if (!env.BRAND_NAME || !env.CONTACT_EMAIL) return null;
  return { brandName: env.BRAND_NAME, contactEmail: env.CONTACT_EMAIL };
}

/** @type {Record<string, string[]>} */
const ALLOWED_METHODS = {
  "/": ["GET"],
  "/health": ["GET"],
  "/status": ["GET"],
  "/privacy": ["GET"],
  "/terms": ["GET"],
  "/sms": ["GET", "POST"],
  "/twilio": ["POST"],
  "/admin/forget": ["POST"],
};

/**
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 */
export async function answerRequest(request, env, now) {
  const { pathname } = new URL(request.url);
  const methods = ALLOWED_METHODS[pathname];
  if (!methods) return answerText("Not found.", 404);
  if (!methods.includes(request.method)) {
    return answerText(`Use ${methods.join(" or ")}.`, 405, { Allow: methods.join(", ") });
  }
  if (pathname === "/health") return answerText("ok");
  if (pathname === "/status") return answerStatus(request, env, now);
  if (pathname === "/admin/forget") return answerForget(request, env, now);
  const site = readSite(env);
  if (site === null) {
    return answerText(
      "This Worker has no BRAND_NAME or CONTACT_EMAIL yet. See Setup in the README.",
      503,
    );
  }
  if (pathname === "/") return answerPage("Laundry Machine Availability", writeHomePage(site));
  if (pathname === "/privacy") return answerPage("Privacy Policy", writePrivacyPage(site));
  if (pathname === "/terms") return answerPage("Terms & Conditions", writeTermsPage(site));
  if (pathname === "/twilio") return answerIncomingText(request, env, site, now);
  return answerSignUp(request, env, site, now);
}
