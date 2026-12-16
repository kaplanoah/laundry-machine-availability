import test from "node:test";
import assert from "node:assert/strict";
import { SITE_ISSUE_TITLE, nameQuietIssue } from "../scripts/site-issues.js";
import { watchSite } from "../scripts/watch-site.js";

const SITE_URL = "https://example.com";
const REPOSITORY = "owner/repo";
const RUN_URL = "https://github.com/owner/repo/actions/runs/1";
const API = `https://api.github.com/repos/${REPOSITORY}`;
const WASHER = { sensor: "washer", reporting: true, batteryLow: false, batteryCharged: true };

/**
 * The site answering `health` (or failing when null), and GitHub with `openIssues` open, recording
 * each call that writes.
 * @param {object | null} health
 * @param {{ number: number, title: string }[]} openIssues
 */
async function watch(health, openIssues) {
  /** @type {{ method: string, path: string, body: any }[]} */
  const writes = [];
  /** @type {string[]} */
  const issuePages = [];
  /** @type {typeof fetch} */
  const fetcher = async (url, init = {}) => {
    const address = String(url);
    if (new URL(address).origin === SITE_URL) {
      if (health === null) return new Response("Error", { status: 500 });
      return address.endsWith("/health") ? Response.json(health) : new Response("<html>");
    }
    const path = address.replace(API, "");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer token");
    const method = init.method ?? "GET";
    if (method === "GET") {
      issuePages.push(path);
      return Response.json(path.endsWith("page=1") ? openIssues : []);
    }
    writes.push({ method, path, body: JSON.parse(String(init.body)) });
    return Response.json({ number: 9 });
  };
  const lines = await watchSite({
    siteUrl: SITE_URL,
    repository: REPOSITORY,
    token: "token",
    runUrl: RUN_URL,
    fetcher,
    pause: async () => {},
  });
  return { lines, writes, issuePages };
}

test("opens an issue when the site stops answering", async () => {
  const { lines, writes } = await watch(null, []);
  assert.deepEqual(lines, ["Site: / answered 500", `::warning::${SITE_ISSUE_TITLE}: opened #9`]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].path, "/issues");
  assert.equal(writes[0].body.title, SITE_ISSUE_TITLE);
  assert.doesNotMatch(writes[0].body.body, /example\.com/);
});

test("closes the site's issue and opens one for a quiet sensor", async () => {
  const quiet = { ok: true, sensors: [{ ...WASHER, reporting: false }] };
  const { lines, writes } = await watch(quiet, [{ number: 3, title: SITE_ISSUE_TITLE }]);
  assert.deepEqual(lines, [
    "Site: answering",
    "Sensor washer: not reporting, battery fine",
    'Closed #3, "The website isn\'t answering"',
    `::warning::${nameQuietIssue("washer")}: opened #9`,
  ]);
  assert.deepEqual(
    writes.map(({ method, path }) => `${method} ${path}`),
    ["POST /issues/3/comments", "PATCH /issues/3", "POST /issues"],
  );
  assert.deepEqual(writes[1].body, { state: "closed", state_reason: "completed" });
});

test("reads every page of open issues, and changes nothing while all is well", async () => {
  const many = Array.from({ length: 100 }, (_, index) => ({ number: index + 10, title: "Other" }));
  const { lines, writes, issuePages } = await watch({ ok: true, sensors: [WASHER] }, many);
  assert.deepEqual(issuePages, [
    "/issues?state=open&per_page=100&page=1",
    "/issues?state=open&per_page=100&page=2",
  ]);
  assert.deepEqual(lines, ["Site: answering", "Sensor washer: reporting, battery fine"]);
  assert.deepEqual(writes, []);
});

test("keeps an open issue open without writing to it again", async () => {
  const lowBattery = { ...WASHER, batteryLow: true, batteryCharged: false };
  const title = "The washing machine sensor's battery is low";
  const { lines, writes } = await watch({ ok: true, sensors: [lowBattery] }, [
    { number: 4, title },
  ]);
  assert.equal(lines.at(-1), `::warning::${title}: #4 is still open`);
  assert.deepEqual(writes, []);
});
