import test from "node:test";
import assert from "node:assert/strict";
import {
  isPhrasingSafe,
  isTemplateSafe,
  MAX_PHRASED_LENGTH,
} from "../worker/src/phrasing-check.js";
import { writeStatusTemplate } from "../worker/src/status-text.js";

const RUNNING =
  "The washing machine is in use. It started at 7:42 PM and a normal cycle ends around 8:35 PM. Longer cycles can run until about 9:20 PM.";
const GOOD_RUNNING =
  "The washing machine is in use, so wait until around 8:35 PM. The cycle started at 7:42 PM, and longer ones can run until about 9:20 PM.";
const FINISHED = "The washing machine finished about 5 minutes ago. Clothes may still be inside.";
const UNKNOWN =
  "The sensor hasn't reported since Dec 13 at 7:42 PM, so the washing machine's status is unknown. Check the machine directly or try again later.";

test("accepts a rewording that keeps every fact and the status's meaning", () => {
  assert.ok(isPhrasingSafe(GOOD_RUNNING, RUNNING, "running"));
  assert.ok(
    isPhrasingSafe(
      "Right now the washing machine is available.",
      "The washing machine is available right now.",
      "available",
    ),
  );
  assert.ok(
    isPhrasingSafe(
      "The washing machine finished about 5 minutes ago, and clothes may still be inside.",
      FINISHED,
      "finished",
    ),
  );
  assert.ok(
    isPhrasingSafe(
      "The washing machine's status is unknown, since the sensor hasn't reported since Dec 13 at 7:42 PM. Best to check in person.",
      UNKNOWN,
      "unknown",
    ),
  );
});

test("refuses a rewording that changes, drops or invents a time or number", () => {
  const changed = GOOD_RUNNING.replace("8:35 PM", "8:45 PM");
  const swapped = GOOD_RUNNING.replace("8:35 PM", "8:35 AM");
  const dropped = "The washing machine is in use until around 8:35 PM. It started at 7:42 PM.";
  const invented = GOOD_RUNNING + " About 53 minutes left.";
  const inWords = GOOD_RUNNING + " About an hour left.";
  for (const phrased of [changed, swapped, dropped, invented, inWords]) {
    assert.equal(isPhrasingSafe(phrased, RUNNING, "running"), false, phrased);
  }
  assert.equal(
    isPhrasingSafe("The washing machine finished about 15 minutes ago.", FINISHED, "finished"),
    false,
  );
  assert.equal(
    isPhrasingSafe(
      "The washing machine is in use since 1:42 AM.",
      "The washing machine is in use. It started at 1:42 AM UTC and is running longer than usual.",
      "running",
    ),
    false,
  );
});

test("refuses a rewording that says the opposite or leaves out the status", () => {
  const available = "The washing machine is available right now.";
  assert.equal(isPhrasingSafe("The washing machine is in use.", available, "available"), false);
  assert.equal(isPhrasingSafe("The washing machine is ready.", available, "available"), false);
  assert.equal(
    isPhrasingSafe(
      "The washing machine is available now. It started at 7:42 PM, normal end 8:35 PM, longer until about 9:20 PM.",
      RUNNING,
      "running",
    ),
    false,
  );
  assert.equal(isPhrasingSafe("It is available right now.", available, "available"), false);
  const negated = [
    ["The washing machine is not available right now.", available, "available"],
    ["The washing machine isn't available right now.", available, "available"],
    ["The washing machine is unavailable right now.", available, "available"],
    [
      "The washing machine is unfinished about 5 minutes ago, and clothes may still be inside.",
      FINISHED,
      "finished",
    ],
    [
      "The washing machine is not in use. It started at 7:42 PM, a normal cycle ends around 8:35 PM and longer ones run until about 9:20 PM.",
      RUNNING,
      "running",
    ],
    [
      "The washing machine has not finished about 5 minutes ago, and clothes may still be inside.",
      FINISHED,
      "finished",
    ],
    [
      "The washing machine's status is not unknown: the sensor reported Dec 13 at 7:42 PM.",
      UNKNOWN,
      "unknown",
    ],
  ];
  for (const [phrased, sentence, kind] of negated) {
    assert.equal(
      isPhrasingSafe(
        phrased,
        sentence,
        /** @type {import("../worker/src/machine-status.js").MachineStatus["kind"]} */ (kind),
      ),
      false,
      phrased,
    );
  }
});

test("refuses a rewording that breaks the wording rules", () => {
  const available = "The washing machine is available right now.";
  const broken = [
    "Yes, you can use the washing machine. It is available right now.",
    "We checked: the washing machine is available right now.",
    "The washer is available right now.",
    "The washing machine is free and available right now.",
    "The washing machine is available right now. See https://example.com",
    "The washing machine is **available** right now.",
    "Good timing: the washing machine is available right now.",
    "Great news, the washing machine is available right now.",
    "The washing machine is available right now!",
    "The washing machine is available right now.\nGo ahead.",
    "The washing machine is available right now — go ahead.",
    "The washing machine is available right now." + " Go ahead.".repeat(MAX_PHRASED_LENGTH / 10),
    "",
  ];
  for (const phrased of broken) {
    assert.equal(isPhrasingSafe(phrased, available, "available"), false, phrased);
  }
});

test("accepts a reworded template only if it uses each placeholder once and writes no number", () => {
  const template =
    "The washing machine is in use. It started at {start} and a normal cycle ends around {normal_end}. Longer cycles can run until about {long_end}.";
  const reordered =
    "A normal cycle ends around {normal_end}. The washing machine has been in use since {start}, and a longer cycle can run until about {long_end}.";
  assert.ok(isTemplateSafe(reordered, template));
  const broken = [
    "The washing machine has been in use since {start} and should end around {normal_end}.",
    "The washing machine has been in use since {start}, ending at {normal_end} or {normal_end}.",
    "In use since {start} until {normal_end} or {long_end}, so about {minutes_left}.",
    "In use since 7:42 PM, ending around {normal_end}, at the latest {long_end}.",
    "In use since {start}, ending around {normal_end}, at the latest {long_end}, so 50 minutes.",
    "The washing machine is in use. It started at {normal_end} and a normal cycle ends around {start}. Longer cycles can run until about {long_end}.",
    "The washing machine is in use. It started at {start} and a normal cycle ends around {long_end}. Longer cycles can run until about {normal_end}.",
    "The washing machine has been in use since {start} until about {normal_end} or {long_end}.",
  ];
  for (const phrased of broken) {
    assert.equal(isTemplateSafe(phrased, template), false, phrased);
  }
});

test("accepts every fixed template as its own rewording", () => {
  const now = 1_800_000_000_000;
  /** @type {import("../worker/src/machine-status.js").MachineStatus[]} */
  const statuses = [
    { kind: "available" },
    {
      kind: "running",
      startedAt: now - 1,
      expectedEndAt: now + 1,
      longEndAt: now + 2,
      runningLong: false,
    },
    {
      kind: "running",
      startedAt: now - 1,
      expectedEndAt: now - 1,
      longEndAt: now + 2,
      runningLong: true,
    },
    {
      kind: "running",
      startedAt: now - 3,
      expectedEndAt: now - 2,
      longEndAt: now - 1,
      runningLong: true,
    },
    { kind: "finished", endedAt: now - 1 },
    { kind: "unknown", lastReadingAt: now - 1 },
    { kind: "unknown", lastReadingAt: null },
  ];
  for (const status of statuses) {
    const template = writeStatusTemplate(status, now);
    assert.ok(isTemplateSafe(template, template), template);
  }
});
