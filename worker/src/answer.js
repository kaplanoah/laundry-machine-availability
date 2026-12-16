import { answerForget, answerSiriReset } from "./forget.js";
import { answerHealth } from "./health-check.js";
import { answerPage } from "./html.js";
import { answerReading } from "./incoming-reading.js";
import { answerIncomingText } from "./incoming-text.js";
import { writeHomePage, writePrivacyPage, writeTermsPage } from "./pages.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { answerText } from "./responses.js";
import { answerSignUp } from "./sign-up.js";
import { answerStatus } from "./status.js";

/**
 * Who runs this copy, or null when its owner hasn't set it on the Worker yet.
 * @param {import("./env.js").Env} env
 * @returns {import("./pages.js").Site | null}
 */
function readSite(env) {
  if (!env.BRAND_NAME || !env.CONTACT_EMAIL) return null;
  return {
    brandName: env.BRAND_NAME,
    contactEmail: env.CONTACT_EMAIL,
    textingNumber: normalizeUsPhoneNumber(env.TEXTING_NUMBER ?? ""),
  };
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
  "/admin/reset-siri": ["POST"],
  "/readings": ["POST"],
};

/**
 * Tells browsers to use only HTTPS on this site for a year, so a typed or old http:// link can't
 * load a page where a password manager won't fill the access code.
 */
const STRICT_TRANSPORT_SECURITY = "max-age=31536000; includeSubDomains";

/**
 * Answers a request over HTTPS. A page asked for over plain HTTP is sent to its HTTPS address,
 * and anything else over HTTP is refused, so nothing sent to the Worker travels unencrypted.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @param {typeof fetch} [fetcher] Reaches Twilio and the Claude API; tests pass a fake.
 */
export async function answerRequest(request, env, now, fetcher = fetch) {
  const url = new URL(request.url);
  if (url.protocol === "http:") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return answerText("Use https:// for this address.", 403);
    }
    url.protocol = "https:";
    return new Response(null, { status: 301, headers: { Location: url.href } });
  }
  const response = await routeRequest(request, env, now, fetcher);
  response.headers.set("Strict-Transport-Security", STRICT_TRANSPORT_SECURITY);
  return response;
}

/**
 * Sends each request to the one handler for its path, after refusing unknown paths and methods.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @param {typeof fetch} fetcher
 */
async function routeRequest(request, env, now, fetcher) {
  const { pathname } = new URL(request.url);
  const methods = ALLOWED_METHODS[pathname];
  if (!methods) return answerText("Not found.", 404);
  if (!methods.includes(request.method)) {
    return answerText(`Use ${methods.join(" or ")}.`, 405, { Allow: methods.join(", ") });
  }
  if (pathname === "/health") return answerHealth(env, now);
  if (pathname === "/status") return answerStatus(request, env, now, fetcher);
  if (pathname === "/admin/forget") return answerForget(request, env, now);
  if (pathname === "/admin/reset-siri") return answerSiriReset(request, env, now);
  if (pathname === "/readings") return answerReading(request, env, now);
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
  if (pathname === "/twilio") return answerIncomingText(request, env, site, now, fetcher);
  return answerSignUp(request, env, site, now, fetcher);
}
