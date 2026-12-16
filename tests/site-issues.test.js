import test from "node:test";
import assert from "node:assert/strict";
import {
  SITE_ISSUE_TITLE,
  listFindings,
  nameBatteryIssue,
  nameQuietIssue,
  planIssues,
} from "../scripts/site-issues.js";

const RUN_URL = "https://github.com/owner/repo/actions/runs/1";
const WASHER = { sensor: "washer", reporting: true, batteryLow: false, batteryCharged: true };
const QUIET = nameQuietIssue("washer");
const BATTERY = nameBatteryIssue("washer");

/** @param {import("../scripts/check-site.js").SiteCheck} check */
const listFailing = (check) =>
  listFindings(check, RUN_URL).map(({ title, failing }) => ({ title, failing }));

test("names each issue in plain words", () => {
  assert.equal(SITE_ISSUE_TITLE, "The website isn't answering");
  assert.equal(QUIET, "The washing machine sensor isn't reporting");
  assert.equal(BATTERY, "The washing machine sensor's battery is low");
});

test("knows nothing of the sensors while the site is down", () => {
  const findings = listFindings({ status: "down", reason: "/health answered 503" }, RUN_URL);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].failing, true);
  assert.match(findings[0].body, /^Checked twice a minute apart, \/health answered 503\./);
  assert.match(findings[0].body, /actions\/runs\/1/);
});

test("finds each sensor that isn't reporting or whose battery is low", () => {
  assert.deepEqual(listFailing({ status: "answering", sensors: [WASHER] }), [
    { title: SITE_ISSUE_TITLE, failing: false },
    { title: QUIET, failing: false },
    { title: BATTERY, failing: false },
  ]);
  const dead = { ...WASHER, reporting: false, batteryLow: true, batteryCharged: false };
  assert.deepEqual(listFailing({ status: "answering", sensors: [dead] }).slice(1), [
    { title: QUIET, failing: true },
    { title: BATTERY, failing: true },
  ]);
  const findings = listFindings({ status: "answering", sensors: [dead] }, RUN_URL);
  assert.match(findings[1].body, /60 minutes or more.*bridge upstairs has power and Wi-Fi/);
  assert.match(findings[2].body, /below 3\.5 V.*back above 3\.8 V/s);
});

test("leaves a low battery's issue alone until the battery is charged", () => {
  const between = { ...WASHER, batteryCharged: false };
  assert.equal(listFailing({ status: "answering", sensors: [between] })[2].failing, null);
});

test("opens an issue once, keeps it while the problem lasts, and closes it once it's over", () => {
  const failing = {
    title: QUIET,
    failing: true,
    body: "Body",
    recovery: "The sensor reports again",
  };
  assert.deepEqual(planIssues([failing], [], RUN_URL), [
    { action: "open", title: QUIET, body: "Body" },
  ]);
  const open = [{ number: 4, title: QUIET }];
  assert.deepEqual(planIssues([failing], open, RUN_URL), [
    { action: "keep", number: 4, title: QUIET },
  ]);
  assert.deepEqual(planIssues([{ ...failing, failing: false }], open, RUN_URL), [
    {
      action: "close",
      number: 4,
      title: QUIET,
      comment: `The sensor reports again, as of [this run](${RUN_URL}).`,
    },
  ]);
  assert.deepEqual(planIssues([{ ...failing, failing: null }], open, RUN_URL), []);
  assert.deepEqual(planIssues([{ ...failing, failing: false }], [], RUN_URL), []);
});

test("leaves pull requests and issues it didn't find alone", () => {
  const failing = { title: QUIET, failing: false, body: "Body", recovery: "Back" };
  const openIssues = [
    { number: 5, title: QUIET, pull_request: {} },
    { number: 6, title: SITE_ISSUE_TITLE },
  ];
  assert.deepEqual(planIssues([failing], openIssues, RUN_URL), []);
  assert.deepEqual(planIssues([{ ...failing, failing: true }], openIssues, RUN_URL), [
    { action: "open", title: QUIET, body: "Body" },
  ]);
});
