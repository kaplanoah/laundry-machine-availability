import test from "node:test";
import assert from "node:assert/strict";
import { phraseStatus } from "../worker/src/phrase-status.js";

const AVAILABLE = /** @type {const} */ ({ kind: "available" });
const FIXED = "The washing machine is available right now.";
const PHRASED = "Good news: the washing machine is available right now.";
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
