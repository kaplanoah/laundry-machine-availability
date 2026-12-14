import { answerForget } from "./forget.js";
import { answerPage } from "./html.js";
import { answerReading } from "./incoming-reading.js";
import { answerIncomingText } from "./incoming-text.js";
import { writeHomePage, writePrivacyPage, writeTermsPage } from "./pages.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import { answerText } from "./responses.js";
import { answerSignUp } from "./sign-up.js";
import { answerStatus } from "./status.js";
import { readAppIcon } from "./app-icon.js";
import { answerWasherPage } from "./washer-page.js";
import { writeManifest } from "./washer-pages.js";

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
  "/washing-machine": ["GET", "POST"],
  "/washer": ["GET"],
  "/manifest.webmanifest": ["GET"],
  "/icon.png": ["GET"],
  "/twilio": ["POST"],
  "/admin/forget": ["POST"],
  "/readings": ["POST"],
};

/**
 * Sends each request to the one handler for its path, after refusing unknown paths and methods.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @param {typeof fetch} [fetcher] Reaches Twilio to send texts; tests pass a fake.
 */
export async function answerRequest(request, env, now, fetcher = fetch) {
  const { pathname } = new URL(request.url);
  const methods = ALLOWED_METHODS[pathname];
  if (!methods) return answerText("Not found.", 404);
  if (!methods.includes(request.method)) {
    return answerText(`Use ${methods.join(" or ")}.`, 405, { Allow: methods.join(", ") });
  }
  if (pathname === "/health") return answerText("ok");
  if (pathname === "/status") return answerStatus(request, env, now);
  if (pathname === "/admin/forget") return answerForget(request, env, now);
  if (pathname === "/readings") return answerReading(request, env, now);
  if (pathname === "/washing-machine") return answerWasherPage(request, env, now);
  // The page's old address, still saved in home-screen icons and bookmarks.
  if (pathname === "/washer") {
    return new Response(null, {
      status: 301,
      headers: { Location: "/washing-machine", "Cache-Control": "no-store" },
    });
  }
  if (pathname === "/manifest.webmanifest") {
    return new Response(writeManifest(), {
      headers: {
        "Content-Type": "application/manifest+json",
        "Cache-Control": "public, max-age=86400",
      },
    });
  }
  if (pathname === "/icon.png") {
    return new Response(readAppIcon(), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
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
  return answerSignUp(request, env, site, now, fetcher);
}
