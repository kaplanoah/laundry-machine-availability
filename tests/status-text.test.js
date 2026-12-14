import test from "node:test";
import assert from "node:assert/strict";
import { writeStatusReply, writeStatusSentence } from "../worker/src/status-text.js";

const MINUTE_MS = 60_000;
const TIME_ZONE = "America/Chicago";
// 7:42 PM in Chicago on Dec 13.
const STARTED_AT = Date.UTC(2026, 11, 14, 1, 42);
const NOW = STARTED_AT + 20 * MINUTE_MS;

/** @type {import("../worker/src/machine-status.js").MachineStatus} */
const RUNNING = {
  kind: "running",
  startedAt: STARTED_AT,
  expectedEndAt: STARTED_AT + 53 * MINUTE_MS,
  longEndAt: STARTED_AT + 98 * MINUTE_MS,
  runningLong: false,
};

test("words each status as the campaign's sample messages registered it", () => {
  /** @param {import("../worker/src/machine-status.js").MachineStatus} status */
  const reply = (status) =>
    writeStatusReply("Alex Sample", status, writeStatusSentence(status, NOW, TIME_ZONE));
  assert.equal(
    reply({ kind: "available" }),
    "Alex Sample's Washing Machine Availability: The washing machine is available right now. Reply STOP to opt out.",
  );
  assert.equal(
    reply(RUNNING),
    "Alex Sample's Washing Machine Availability: The washing machine is in use. It started at 7:42 PM and a normal cycle ends around 8:35 PM. Longer cycles can run until about 9:20 PM.",
  );
  assert.equal(
    reply({ kind: "finished", endedAt: NOW - 10 * MINUTE_MS }),
    "Alex Sample's Washing Machine Availability: The washing machine finished about 10 minutes ago. Clothes may still be inside.",
  );
  assert.equal(
    reply({ kind: "unknown", lastReadingAt: STARTED_AT - 92 * MINUTE_MS }),
    "Alex Sample's Washing Machine Availability: The sensor hasn't reported since 6:10 PM, so the washing machine's status is unknown. Check the machine directly or try again later.",
  );
});

test("never names an end that has passed while the washer still runs", () => {
  const pastNormal = { ...RUNNING, runningLong: true };
  assert.equal(
    writeStatusSentence(pastNormal, STARTED_AT + 60 * MINUTE_MS, TIME_ZONE),
    "The washing machine is in use. It started at 7:42 PM and is running longer than a normal cycle. Longer cycles can run until about 9:20 PM.",
  );
  assert.equal(
    writeStatusSentence(pastNormal, STARTED_AT + 98 * MINUTE_MS, TIME_ZONE),
    "The washing machine is in use. It started at 7:42 PM and is running longer than usual.",
  );
});

test("says the sensor hasn't reported yet before its first reading", () => {
  assert.equal(
    writeStatusSentence({ kind: "unknown", lastReadingAt: null }, NOW, TIME_ZONE),
    "The sensor hasn't reported yet, so the washing machine's status is unknown. Check the machine directly or try again later.",
  );
});

test("names the day of a last report from before today", () => {
  const sentence = writeStatusSentence(
    { kind: "unknown", lastReadingAt: STARTED_AT - 2 * 24 * 60 * MINUTE_MS },
    NOW,
    TIME_ZONE,
  );
  assert.match(sentence, /since Dec 11 at 7:42 PM,/);
});

test("counts minutes since a cycle finished, never fewer than one", () => {
  /** @param {number} endedAt */
  const finished = (endedAt) => writeStatusSentence({ kind: "finished", endedAt }, NOW, TIME_ZONE);
  assert.match(finished(NOW - 10_000), /about 1 minute ago/);
  assert.match(finished(NOW - 90_000), /about 2 minutes ago/);
});

test("marks times as UTC when no time zone is set", () => {
  assert.match(writeStatusSentence(RUNNING, NOW, "UTC"), /started at 1:42 AM UTC/);
});

test("keeps every status text plain ASCII with no links, so a text stays cheap and allowed", () => {
  const statuses = [
    { kind: "available" },
    RUNNING,
    { kind: "finished", endedAt: NOW - MINUTE_MS },
    { kind: "unknown", lastReadingAt: STARTED_AT },
  ];
  for (const status of /** @type {import("../worker/src/machine-status.js").MachineStatus[]} */ (
    statuses
  )) {
    const reply = writeStatusReply(
      "Alex Sample",
      status,
      writeStatusSentence(status, NOW, TIME_ZONE),
    );
    assert.match(reply, /^[\x20-\x7e]+$/);
    assert.doesNotMatch(reply, /https?:|www\./);
  }
});

test("a reply after the first leaves out the brand name but keeps the opt-out reminder", () => {
  assert.equal(
    writeStatusReply(null, { kind: "available" }, "The washing machine is available right now."),
    "The washing machine is available right now. Reply STOP to opt out.",
  );
});
