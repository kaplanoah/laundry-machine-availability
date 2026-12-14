import test from "node:test";
import assert from "node:assert/strict";
import { writeHealthText } from "../worker/src/health.js";
import { writeStatusReply, writeWatchText } from "../worker/src/status-text.js";

const MINUTE_MS = 60_000;
const NOW = Date.UTC(2026, 11, 14, 2, 2);
const PRONOUNS = /\b(i|i'm|i'll|i've|me|my|we|we'll|we're|we've|us|our|you|you'll|you're|your)\b/i;

/** @type {import("../worker/src/machine-status.js").MachineStatus[]} */
const STATUSES = [
  { kind: "available" },
  {
    kind: "running",
    startedAt: NOW - 20 * MINUTE_MS,
    expectedEndAt: NOW + 33 * MINUTE_MS,
    longEndAt: NOW + 78 * MINUTE_MS,
    runningLong: false,
  },
  { kind: "finished", endedAt: NOW - MINUTE_MS },
  { kind: "unknown", lastReadingAt: NOW - 90 * MINUTE_MS },
];

/** Every text and Siri answer the Worker words itself; Twilio's registered replies are apart. */
function listWorkerTexts() {
  const health = { sensor: "washer", lastReadingAt: NOW - 90 * MINUTE_MS, battery: 3.4 };
  return [
    ...STATUSES.flatMap((status) =>
      [null, "offer", "started"].map((watch) =>
        writeStatusReply(
          "Alex Sample",
          status,
          NOW,
          "UTC",
          /** @type {"offer" | "started" | null} */ (watch),
        ),
      ),
    ),
    writeWatchText("finished"),
    writeWatchText("expired"),
    writeHealthText("offline", health, NOW, "UTC"),
    writeHealthText("low-battery", health, NOW, "UTC"),
    writeHealthText("back", health, NOW, "UTC"),
  ];
}

/** Noah chose this line's wording himself, "you" included. */
const CHOSEN_WORDING = "Got it. Will text you when this cycle finishes.";

test("texts and Siri answers use no personal pronouns, like we or you", () => {
  for (const text of listWorkerTexts()) {
    assert.doesNotMatch(text.replace(CHOSEN_WORDING, ""), PRONOUNS, text);
  }
});

test("the in-use reply ends with a question that YES answers", () => {
  const reply = writeStatusReply(null, STATUSES[1], NOW, "UTC", "offer");
  assert.match(reply, /\? Reply YES\.$/);
});
