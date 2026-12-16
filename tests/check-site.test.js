import test from "node:test";
import assert from "node:assert/strict";
import { checkSite, isHealthAnswer } from "../scripts/check-site.js";

const SITE_URL = "https://example.com";
const WASHER = { sensor: "washer", reporting: true, batteryLow: false, batteryCharged: true };

/**
 * A site that answers each path from `answers`, in turn for each attempt, and records each ask.
 * @param {Record<string, (() => Response | Promise<Response>)[]>} answers
 */
function createFakeSite(answers) {
  /** @type {string[]} */
  const asked = [];
  /** @type {typeof fetch} */
  const fetcher = async (url) => {
    const { pathname } = new URL(String(url));
    asked.push(pathname);
    const answer = answers[pathname].shift();
    if (!answer) throw new Error(`asked ${pathname} more often than expected`);
    return answer();
  };
  return { fetcher, asked };
}

const home = () => new Response("<html></html>");
const health = () => Response.json({ ok: true, sensors: [WASHER] });
const failing = () => new Response("Error", { status: 503 });

/** @param {typeof fetch} fetcher */
async function check(fetcher) {
  let pauses = 0;
  const result = await checkSite({
    siteUrl: SITE_URL,
    fetcher,
    attempts: 2,
    pause: async () => {
      pauses++;
    },
  });
  return { result, pauses };
}

test("reads each sensor's health once the home page and health answer", async () => {
  const site = createFakeSite({ "/": [home], "/health": [health] });
  assert.deepEqual(await check(site.fetcher), {
    result: { status: "answering", sensors: [WASHER] },
    pauses: 0,
  });
  assert.deepEqual(site.asked, ["/", "/health"]);
});

test("asks again after a pause before calling the site down", async () => {
  const hiccup = createFakeSite({ "/": [failing, home], "/health": [health] });
  assert.deepEqual(await check(hiccup.fetcher), {
    result: { status: "answering", sensors: [WASHER] },
    pauses: 1,
  });
  const down = createFakeSite({ "/": [home, home], "/health": [failing, failing] });
  assert.deepEqual(await check(down.fetcher), {
    result: { status: "down", reason: "/health answered 503" },
    pauses: 1,
  });
});

test("says why in words that never hold the site's address or an error's own words", async () => {
  const unreachable = () => {
    throw new TypeError(`fetch failed for ${SITE_URL}`);
  };
  const timedOut = () => {
    throw new DOMException("The operation timed out.", "TimeoutError");
  };
  const garbled = () => new Response("ok");
  const cases = [
    [{ "/": [unreachable, unreachable], "/health": [] }, "/ couldn't be reached"],
    [{ "/": [timedOut, timedOut], "/health": [] }, "/ didn't answer within 10 seconds"],
    [{ "/": [home, home], "/health": [garbled, garbled] }, "/health answered something else"],
  ];
  for (const [answers, reason] of cases) {
    const site = createFakeSite(/** @type {any} */ (answers));
    assert.deepEqual((await check(site.fetcher)).result, { status: "down", reason });
  }
});

test("accepts only health shaped as the Worker gives it", () => {
  assert.equal(isHealthAnswer({ ok: true, sensors: [] }), true);
  assert.equal(isHealthAnswer({ ok: true, sensors: [WASHER] }), true);
  assert.equal(isHealthAnswer(null), false);
  assert.equal(isHealthAnswer("ok"), false);
  assert.equal(isHealthAnswer({ sensors: "washer" }), false);
  assert.equal(isHealthAnswer({ sensors: [null] }), false);
  assert.equal(isHealthAnswer({ sensors: [{ ...WASHER, reporting: "yes" }] }), false);
  assert.equal(isHealthAnswer({ sensors: [{ ...WASHER, batteryLow: undefined }] }), false);
  assert.equal(isHealthAnswer({ sensors: [{ ...WASHER, batteryCharged: 1 }] }), false);
  assert.equal(isHealthAnswer({ sensors: [{ ...WASHER, sensor: 7 }] }), false);
});
