import test from "node:test";
import assert from "node:assert/strict";
import { phraseStatus } from "../worker/src/phrase-status.js";

const AVAILABLE = /** @type {const} */ ({ kind: "available" });
const FIXED = "The washing machine is available right now.";
const PHRASED = "Right now the washing machine is available.";
const VOICE = { now: 1_000_000, timeZone: "UTC" };

test("keeps the fixed wording when no phraser is set up", async () => {
  assert.equal(await phraseStatus(AVAILABLE, "free now?", { ...VOICE, phrase: null }), FIXED);
});

test("sends Claude's wording when it passes every check", async () => {
  /** @type {unknown[][]} */
  const calls = [];
  /** @type {import("../worker/src/claude-phrasing.js").Phraser} */
  const phrase = async (...args) => {
    calls.push(args);
    return PHRASED;
  };
  assert.equal(await phraseStatus(AVAILABLE, "free now?", { ...VOICE, phrase }), PHRASED);
  assert.deepEqual(calls, [[FIXED, "available", "free now?"]]);
});

test("falls back to the fixed wording when Claude's fails a check, gives none, or errs", async () => {
  /** @type {import("../worker/src/claude-phrasing.js").Phraser[]} */
  const phrasers = [
    async () => "The washer is in use.",
    async () => null,
    async () => {
      throw new Error("timed out");
    },
  ];
  for (const phrase of phrasers) {
    assert.equal(await phraseStatus(AVAILABLE, "free now?", { ...VOICE, phrase }), FIXED);
  }
});

test("fills Claude's template with the Worker's own times, and refuses one that writes a time", async () => {
  const now = Date.UTC(2026, 11, 14, 20, 0);
  /** @type {import("../worker/src/machine-status.js").MachineStatus} */
  const running = {
    kind: "running",
    startedAt: now - 20 * 60_000,
    expectedEndAt: now + 33 * 60_000,
    longEndAt: now + 78 * 60_000,
    runningLong: false,
  };
  /** @type {string[]} */
  const templates = [];
  /** @param {string} answer */
  const phraseWith = (answer) => ({
    now,
    timeZone: "UTC",
    /** @type {import("../worker/src/claude-phrasing.js").Phraser} */
    phrase: async (template) => {
      templates.push(template);
      return answer;
    },
  });
  const reordered =
    "A normal cycle ends around {normal_end}. The washing machine has been in use since {start}, and a longer cycle can run until about {long_end}.";
  assert.equal(
    await phraseStatus(running, "when will it be done?", phraseWith(reordered)),
    "A normal cycle ends around 8:33 PM UTC. The washing machine has been in use since 7:40 PM UTC, and a longer cycle can run until about 9:18 PM UTC.",
  );
  assert.match(templates[0], /started at \{start\}.*\{normal_end\}.*\{long_end\}/);
  assert.doesNotMatch(templates[0], /\d/);

  const writesTime = reordered.replace("{start}", "8:33 PM UTC");
  assert.match(
    await phraseStatus(running, null, phraseWith(writesTime)),
    /^The washing machine is in use\. It started at 7:40 PM UTC/,
  );
});
