// Asks the live site whether it answers, and what its health says of each sensor. A site that
// fails is asked again after a pause, so a moment's hiccup isn't an outage.

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * What the check found. A reason is written for a public issue, so it never holds the site's
 * address or an error's own words, which can.
 * @typedef {{ status: "answering", sensors: import("../worker/src/health.js").SensorSummary[] }
 *   | { status: "down", reason: string }} SiteCheck
 */

/**
 * Whether /health's answer has the shape the Worker gives it.
 * @param {unknown} body
 * @returns {body is { sensors: import("../worker/src/health.js").SensorSummary[] }}
 */
export function isHealthAnswer(body) {
  if (typeof body !== "object" || body === null || !("sensors" in body)) return false;
  const { sensors } = body;
  return (
    Array.isArray(sensors) &&
    sensors.every(
      (sensor) =>
        typeof sensor?.sensor === "string" &&
        typeof sensor.reporting === "boolean" &&
        typeof sensor.batteryLow === "boolean" &&
        typeof sensor.batteryCharged === "boolean",
    )
  );
}

/**
 * Fetches one page, or says in public-safe words why it couldn't.
 * @param {string} siteUrl
 * @param {string} path
 * @param {typeof fetch} fetcher
 * @returns {Promise<{ response: Response } | { reason: string }>}
 */
async function fetchPage(siteUrl, path, fetcher) {
  try {
    const response = await fetcher(new URL(path, siteUrl), {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return { reason: `${path} answered ${response.status}` };
    return { response };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return {
      reason: timedOut
        ? `${path} didn't answer within ${REQUEST_TIMEOUT_MS / 1000} seconds`
        : `${path} couldn't be reached`,
    };
  }
}

/**
 * Asks the site once: its home page must open and its health must answer.
 * @param {string} siteUrl
 * @param {typeof fetch} fetcher
 * @returns {Promise<SiteCheck>}
 */
async function checkSiteOnce(siteUrl, fetcher) {
  const home = await fetchPage(siteUrl, "/", fetcher);
  if ("reason" in home) return { status: "down", reason: home.reason };
  const health = await fetchPage(siteUrl, "/health", fetcher);
  if ("reason" in health) return { status: "down", reason: health.reason };
  const body = await health.response.json().catch(() => null);
  if (!isHealthAnswer(body)) return { status: "down", reason: "/health answered something else" };
  return { status: "answering", sensors: body.sensors };
}

/**
 * @param {object} options
 * @param {string} options.siteUrl
 * @param {typeof fetch} options.fetcher
 * @param {number} options.attempts
 * @param {() => Promise<void>} options.pause Waits between attempts.
 * @returns {Promise<SiteCheck>}
 */
export async function checkSite({ siteUrl, fetcher, attempts, pause }) {
  let check = await checkSiteOnce(siteUrl, fetcher);
  for (let attempt = 1; attempt < attempts && check.status === "down"; attempt++) {
    await pause();
    check = await checkSiteOnce(siteUrl, fetcher);
  }
  return check;
}
