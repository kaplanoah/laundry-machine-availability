import test from "node:test";
import assert from "node:assert/strict";
import {
  FAILURE_WINDOW_MS,
  countRecentFailures,
  createAttemptsTable,
  recordFailure,
} from "../worker/src/attempts.js";
import { createSqlStorage } from "./fake-attempt-log.js";

function createLog() {
  const sql = createSqlStorage();
  createAttemptsTable(sql);
  return sql;
}

test("counts a client's failures within the window", () => {
  const sql = createLog();
  recordFailure(sql, "client-a", 1_000);
  recordFailure(sql, "client-a", 2_000);
  recordFailure(sql, "client-b", 2_000);
  assert.equal(countRecentFailures(sql, "client-a", 3_000), 2);
  assert.equal(countRecentFailures(sql, "client-b", 3_000), 1);
  assert.equal(countRecentFailures(sql, "client-c", 3_000), 0);
});

test("forgets failures once the window has passed", () => {
  const sql = createLog();
  recordFailure(sql, "client-a", 1_000);
  recordFailure(sql, "client-a", 5_000);
  assert.equal(countRecentFailures(sql, "client-a", 1_000 + FAILURE_WINDOW_MS), 1);
  assert.equal(countRecentFailures(sql, "client-a", 5_000 + FAILURE_WINDOW_MS), 0);
});

test("creating the table twice keeps what it holds", () => {
  const sql = createLog();
  recordFailure(sql, "client-a", 1_000);
  createAttemptsTable(sql);
  assert.equal(countRecentFailures(sql, "client-a", 2_000), 1);
});
