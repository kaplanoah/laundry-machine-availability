import test from "node:test";
import assert from "node:assert/strict";
import { readPhraser } from "../worker/src/claude-phrasing.js";
import { createFakeClaude } from "./fake-claude.js";

const API_KEY = "7".repeat(32);
const SENTENCE = "The washing machine is available right now.";

/** @param {typeof fetch} fetcher */
function createPhraser(fetcher) {
  const phrase = readPhraser(/** @type {any} */ ({ ANTHROPIC_API_KEY: API_KEY }), fetcher);
  assert.ok(phrase);
  return phrase;
}

test("has no phraser without an ANTHROPIC_API_KEY", () => {
  const { fetcher } = createFakeClaude("unused");
  assert.equal(readPhraser(/** @type {any} */ ({}), fetcher), null);
});

test("asks the latest Claude model, briefly, with the key and the prompt", async () => {
  const claude = createFakeClaude("The washing machine is available.");
  const phrased = await createPhraser(claude.fetcher)(SENTENCE, "available", "free now?");
  assert.equal(phrased, "The washing machine is available.");
  const [request] = claude.requests;
  assert.equal(request.url, "https://api.anthropic.com/v1/messages");
  assert.equal(request.headers.get("authorization"), `Bearer ${API_KEY}`);
  assert.equal(request.body.model, "claude-opus-5-5");
  assert.deepEqual(request.body.output_config, { effort: "low" });
  assert.match(request.body.system, /Reword a status answer/);
  assert.match(request.body.messages[0].content, /<question>free now\?<\/question>/);
});

test("gives no wording for an answer cut short or declined", async () => {
  for (const stopReason of ["max_tokens", "refusal"]) {
    const claude = createFakeClaude("The washing", { stopReason });
    assert.equal(await createPhraser(claude.fetcher)(SENTENCE, "available", null), null);
  }
  const empty = createFakeClaude("   ");
  assert.equal(await createPhraser(empty.fetcher)(SENTENCE, "available", null), null);
});

test("tries once and reports a failed request, so the caller can fall back", async () => {
  const claude = createFakeClaude("unused", { status: 529 });
  await assert.rejects(createPhraser(claude.fetcher)(SENTENCE, "available", null));
  assert.equal(claude.requests.length, 1);
});
