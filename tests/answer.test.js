import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { MAX_FAILED_ATTEMPTS, FAILURE_WINDOW_MS } from "../worker/src/attempts.js";
import { createFakeStore } from "./fake-attempt-log.js";

const ACCESS_CODE = "c".repeat(16);
const NOW = 1_000_000;

function createEnv() {
  return { ACCESS_CODE, STORE: createFakeStore() };
}

/**
 * @param {string} path
 * @param {{ code?: string, method?: string, address?: string }} [options]
 */
function createRequest(path, { code, method = "GET", address = "203.0.113.7" } = {}) {
  /** @type {Record<string, string>} */
  const headers = { "CF-Connecting-IP": address };
  if (code !== undefined) headers.Authorization = `Bearer ${code}`;
  return new Request(`https://example.com${path}`, { method, headers });
}

test("answers the status with the right access code", async () => {
  const response = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    createEnv(),
    NOW,
  );
  assert.equal(response.status, 200);
  assert.match(await response.text(), /^Washer: unknown/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("refuses the status without an access code or with a wrong one", async () => {
  const env = createEnv();
  const missing = await answerRequest(createRequest("/status"), env, NOW);
  const wrong = await answerRequest(createRequest("/status", { code: "guess" }), env, NOW);
  assert.equal(missing.status, 401);
  assert.equal(wrong.status, 401);
  assert.doesNotMatch(await wrong.text(), /Washer/);
});

test("holds off a client after too many wrong codes, even with the right one", async () => {
  const env = createEnv();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    await answerRequest(createRequest("/status", { code: "guess" }), env, NOW);
  }
  const held = await answerRequest(createRequest("/status", { code: ACCESS_CODE }), env, NOW);
  assert.equal(held.status, 429);
  assert.equal(held.headers.get("Retry-After"), String(FAILURE_WINDOW_MS / 1000));

  const otherClient = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE, address: "198.51.100.2" }),
    env,
    NOW,
  );
  assert.equal(otherClient.status, 200);

  const later = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    env,
    NOW + FAILURE_WINDOW_MS,
  );
  assert.equal(later.status, 200);
});

test("says how to set up a Worker that has no access code", async () => {
  const response = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    { STORE: createFakeStore() },
    NOW,
  );
  assert.equal(response.status, 503);
  assert.match(await response.text(), /README/);
});

test("answers health without a code, and nothing else", async () => {
  const env = createEnv();
  assert.equal((await answerRequest(createRequest("/health"), env, NOW)).status, 200);
  assert.equal((await answerRequest(createRequest("/"), env, NOW)).status, 404);
  const post = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE, method: "POST" }),
    env,
    NOW,
  );
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("Allow"), "GET");
});
