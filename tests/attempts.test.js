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
    assert.notEqual(await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000), null);
  }
  assert.equal(await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000), null);
  assert.notEqual(await beginAttempt(sql, "ACCESS_CODE", "198.51.100.2", 1_000), null);
});

test("parallel attempts can't slip past the limit", async () => {
  const sql = createLog();
  const attempts = await Promise.all(
    Array.from({ length: 200 }, () => beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000)),
  );
  assert.equal(attempts.filter((attempt) => attempt !== null).length, MAX_FAILED_ATTEMPTS);
});

test("holds everyone off once all clients together reach the overall limit", async () => {
  const sql = createLog();
  for (let client = 0; client < MAX_FAILED_ATTEMPTS_OVERALL; client += 1) {
    assert.notEqual(await beginAttempt(sql, "ACCESS_CODE", `198.51.100.${client}`, 1_000), null);
  }
  assert.equal(await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000), null);
});

test("each code has its own limits, so guesses at one never hold off another", async () => {
  const sql = createLog();
  for (let client = 0; client < MAX_FAILED_ATTEMPTS_OVERALL; client += 1) {
    assert.notEqual(await beginAttempt(sql, "ACCESS_CODE", `198.51.100.${client}`, 1_000), null);
  }
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    assert.notEqual(await beginAttempt(sql, "ADMIN_CODE", "198.51.100.1", 1_000), null);
  }
  assert.equal(await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000), null);
  assert.equal(await beginAttempt(sql, "ADMIN_CODE", "198.51.100.1", 1_000), null);
  // The bridge, at the same address as everyone above, still gets through.
  assert.notEqual(await beginAttempt(sql, "BRIDGE_KEY", "198.51.100.1", 1_000), null);
});

test("adds the code column to an attempts table made before codes had their own limits", async () => {
  const sql = createSqlStorage();
  sql.exec("CREATE TABLE failed_attempts (client TEXT NOT NULL, attempted_at INTEGER NOT NULL)");
  sql.exec("CREATE INDEX failed_attempts_by_client ON failed_attempts (client, attempted_at)");
  sql.exec("INSERT INTO failed_attempts VALUES ('old', 1000)");
  createAttemptsTable(sql);
  createAttemptsTable(sql);
  assert.notEqual(await beginAttempt(sql, "BRIDGE_KEY", "203.0.113.7", 2_000), null);
  assert.deepEqual(
    sql.exec("SELECT code_name FROM failed_attempts ORDER BY attempted_at").toArray(),
    [{ code_name: "" }, { code_name: "BRIDGE_KEY" }],
  );
  const indexes = sql
    .exec("PRAGMA index_list(failed_attempts)")
    .toArray()
    .map((row) => row.name);
  assert.deepEqual(indexes, ["failed_attempts_by_code"]);
});

test("a right code's attempt is forgotten, so it never counts", async () => {
  const sql = createLog();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS * 2; attempt += 1) {
    const attemptId = await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000);
    assert.notEqual(attemptId, null);
    forgetAttempt(sql, /** @type {number} */ (attemptId));
  }
  assert.deepEqual(readAttempts(sql), []);
});

test("forgets attempts once the window has passed, and says when the next one expires", async () => {
  const sql = createLog();
  await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000);
  await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 5_000);
  assert.equal(purgeOldAttempts(sql, 2_000), 1_000 + FAILURE_WINDOW_MS);
  assert.equal(purgeOldAttempts(sql, 1_000 + FAILURE_WINDOW_MS), 5_000 + FAILURE_WINDOW_MS);
  assert.equal(readAttempts(sql).length, 1);
  assert.equal(purgeOldAttempts(sql, 5_000 + FAILURE_WINDOW_MS), null);
  assert.deepEqual(readAttempts(sql), []);
});

test("keeps only a keyed hash of the address, the same for each attempt", async () => {
  const sql = createLog();
  await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000);
  await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 2_000);
  const [first, second] = readAttempts(sql);
  assert.equal(first.client, second.client);
  // A random key can put any digits in the hash, so check its shape, not for "203".
  assert.match(String(first.client), /^[0-9a-f]{64}$/);
  assert.doesNotMatch(String(first.client), /203\.0\.113/);
  const otherStore = createLog();
  await beginAttempt(otherStore, "ACCESS_CODE", "203.0.113.7", 1_000);
  assert.notEqual(readAttempts(otherStore)[0].client, first.client, "each store has its own key");
});

test("creating the tables twice keeps what they hold", async () => {
  const sql = createLog();
  await beginAttempt(sql, "ACCESS_CODE", "203.0.113.7", 1_000);
  createAttemptsTable(sql);
  assert.equal(readAttempts(sql).length, 1);
});
