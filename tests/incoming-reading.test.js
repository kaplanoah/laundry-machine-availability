import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { MAX_FAILED_ATTEMPTS_OVERALL } from "../worker/src/attempts.js";
import { createFakeStore } from "./fake-store.js";
import { createSensorReading } from "./sensor-reading-fixture.js";

const BRIDGE_KEY = "b".repeat(32);
const NOW = 1_800_000_000_000;
const READING = createSensorReading();

/** @param {Record<string, string | undefined>} [secrets] */
function createSetup(secrets = { BRIDGE_KEY }) {
  const store = createFakeStore();
  return { env: { ...secrets, STORE: store.binding }, sql: store.sql };
}

/**
 * @param {string | undefined} key
 * @param {string} body
 */
function createReadingRequest(key, body) {
  /** @type {Record<string, string>} */
  const headers = { "CF-Connecting-IP": "203.0.113.7", "Content-Type": "application/json" };
  if (key !== undefined) headers.Authorization = `Bearer ${key}`;
  return new Request("https://example.com/readings", { method: "POST", headers, body });
}

test("keeps a reading the bridge sends with its key", async () => {
  const { env, sql } = createSetup();
  const response = await answerRequest(
    createReadingRequest(BRIDGE_KEY, JSON.stringify(READING)),
    env,
    NOW,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(sql.exec("SELECT sensor, received_at FROM readings").toArray(), [
    { sensor: "washer", received_at: NOW },
  ]);
});

test("refuses a reading without the bridge key, and keeps nothing", async () => {
  const { env, sql } = createSetup();
  const missing = await answerRequest(
    createReadingRequest(undefined, JSON.stringify(READING)),
    env,
    NOW,
  );
  const wrong = await answerRequest(
    createReadingRequest("guess", JSON.stringify(READING)),
    env,
    NOW,
  );
  assert.equal(missing.status, 401);
  assert.equal(wrong.status, 401);
  assert.match(await wrong.text(), /bridge key/);
  assert.equal(sql.exec("SELECT * FROM readings").toArray().length, 0);
});

test("refuses readings until a long enough BRIDGE_KEY is set", async () => {
  for (const secrets of [{}, { BRIDGE_KEY: "s".repeat(15) }]) {
    const { env } = createSetup(secrets);
    const response = await answerRequest(
      createReadingRequest("s".repeat(15), JSON.stringify(READING)),
      env,
      NOW,
    );
    assert.equal(response.status, 503);
    assert.match(await response.text(), /BRIDGE_KEY/);
  }
});

test("says what's wrong with a body that isn't a valid reading", async () => {
  const { env, sql } = createSetup();
  const notJson = await answerRequest(createReadingRequest(BRIDGE_KEY, "washer=1"), env, NOW);
  assert.equal(notJson.status, 400);
  assert.equal(await notJson.text(), "Send the reading as a JSON object.");
  const outOfRange = await answerRequest(
    createReadingRequest(BRIDGE_KEY, JSON.stringify({ ...READING, battery: 9 })),
    env,
    NOW,
  );
  assert.equal(outOfRange.status, 400);
  assert.match(await outOfRange.text(), /^Set battery/);
  assert.equal(sql.exec("SELECT * FROM readings").toArray().length, 0);
});

test("refuses a body too big to be one reading", async () => {
  const { env } = createSetup();
  const padded = JSON.stringify({ ...READING, sensor: "washer" }) + " ".repeat(1024);
  const response = await answerRequest(createReadingRequest(BRIDGE_KEY, padded), env, NOW);
  assert.equal(response.status, 413);
});

test("refuses a body whose stated length is too big, before reading it", async () => {
  const { env } = createSetup();
  const request = createReadingRequest(BRIDGE_KEY, JSON.stringify(READING));
  request.headers.set("Content-Length", "5000");
  const response = await answerRequest(request, env, NOW);
  assert.equal(response.status, 413);
});

test("keeps taking readings while the household's access code is under attack", async () => {
  const ACCESS_CODE = "a".repeat(32);
  const { env, sql } = createSetup({ BRIDGE_KEY, ACCESS_CODE });
  for (let client = 0; client < MAX_FAILED_ATTEMPTS_OVERALL; client += 1) {
    const guess = new Request("https://example.com/status", {
      headers: { "CF-Connecting-IP": `198.51.100.${client}`, Authorization: "Bearer guess" },
    });
    await answerRequest(guess, env, NOW);
  }
  const blocked = new Request("https://example.com/status", {
    headers: { "CF-Connecting-IP": "203.0.113.7", Authorization: `Bearer ${ACCESS_CODE}` },
  });
  assert.equal((await answerRequest(blocked, env, NOW)).status, 429);
  const response = await answerRequest(
    createReadingRequest(BRIDGE_KEY, JSON.stringify(READING)),
    env,
    NOW,
  );
  assert.equal(response.status, 200);
  assert.equal(sql.exec("SELECT * FROM readings").toArray().length, 1);
});
