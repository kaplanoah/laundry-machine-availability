import test from "node:test";
import assert from "node:assert/strict";
import {
  FAILURE_WINDOW_MS,
  MAX_FAILED_ATTEMPTS,
  MAX_FAILED_ATTEMPTS_OVERALL,
  beginAttempt,
  createAttemptsTable,
  forgetAttempt,
  purgeOldAttempts,
} from "../worker/src/attempts.js";
import { createSqlStorage } from "./fake-store.js";

function createLog() {
  const sql = createSqlStorage();
  createAttemptsTable(sql);
  return sql;
}

/** @param {import("../worker/src/attempts.js").SqlStorage} sql */
const readAttempts = (sql) =>
  sql.exec("SELECT client, attempted_at FROM failed_attempts").toArray();

test("lets a client try up to the limit, then holds it off", async () => {
  const sql = createLog();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    assert.notEqual(await beginAttempt(sql, "203.0.113.7", 1_000), null);
  }
  assert.equal(await beginAttempt(sql, "203.0.113.7", 1_000), null);
  assert.notEqual(await beginAttempt(sql, "198.51.100.2", 1_000), null);
});

test("parallel attempts can't slip past the limit", async () => {
  const sql = createLog();
  const attempts = await Promise.all(
    Array.from({ length: 200 }, () => beginAttempt(sql, "203.0.113.7", 1_000)),
  );
  assert.equal(attempts.filter((attempt) => attempt !== null).length, MAX_FAILED_ATTEMPTS);
});

test("holds everyone off once all clients together reach the overall limit", async () => {
  const sql = createLog();
  for (let client = 0; client < MAX_FAILED_ATTEMPTS_OVERALL; client += 1) {
    assert.notEqual(await beginAttempt(sql, `198.51.100.${client}`, 1_000), null);
  }
  assert.equal(await beginAttempt(sql, "203.0.113.7", 1_000), null);
});

test("a right code's attempt is forgotten, so it never counts", async () => {
  const sql = createLog();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS * 2; attempt += 1) {
    const attemptId = await beginAttempt(sql, "203.0.113.7", 1_000);
    assert.notEqual(attemptId, null);
    forgetAttempt(sql, /** @type {number} */ (attemptId));
  }
  assert.deepEqual(readAttempts(sql), []);
});

test("forgets attempts once the window has passed, and says when the next one expires", async () => {
  const sql = createLog();
  await beginAttempt(sql, "203.0.113.7", 1_000);
  await beginAttempt(sql, "203.0.113.7", 5_000);
  assert.equal(purgeOldAttempts(sql, 2_000), 1_000 + FAILURE_WINDOW_MS);
  assert.equal(purgeOldAttempts(sql, 1_000 + FAILURE_WINDOW_MS), 5_000 + FAILURE_WINDOW_MS);
  assert.equal(readAttempts(sql).length, 1);
  assert.equal(purgeOldAttempts(sql, 5_000 + FAILURE_WINDOW_MS), null);
  assert.deepEqual(readAttempts(sql), []);
});

test("keeps only a keyed hash of the address, the same for each attempt", async () => {
  const sql = createLog();
  await beginAttempt(sql, "203.0.113.7", 1_000);
  await beginAttempt(sql, "203.0.113.7", 2_000);
  const [first, second] = readAttempts(sql);
  assert.equal(first.client, second.client);
  assert.doesNotMatch(String(first.client), /203/);
  const otherStore = createLog();
  await beginAttempt(otherStore, "203.0.113.7", 1_000);
  assert.notEqual(readAttempts(otherStore)[0].client, first.client, "each store has its own key");
});

test("creating the tables twice keeps what they hold", async () => {
  const sql = createLog();
  await beginAttempt(sql, "203.0.113.7", 1_000);
  createAttemptsTable(sql);
  assert.equal(readAttempts(sql).length, 1);
});
