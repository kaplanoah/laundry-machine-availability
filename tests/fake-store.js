import { DatabaseSync } from "node:sqlite";
import { countRecentFailures, createAttemptsTable, recordFailure } from "../worker/src/attempts.js";
import {
  createConsentsTable,
  readTextingStatus,
  recordConsent,
  recordOptIn,
  recordOptOut,
} from "../worker/src/consents.js";

/**
 * The store's SQLite storage, played by an in-memory node:sqlite database.
 * @returns {import("../worker/src/attempts.js").SqlStorage}
 */
export function createSqlStorage() {
  const database = new DatabaseSync(":memory:");
  return {
    exec: (query, ...bindings) => {
      const statement = database.prepare(query);
      if (statement.columns().length === 0) {
        statement.run(...bindings);
        return { toArray: () => [] };
      }
      const rows = /** @type {Record<string, unknown>[]} */ (statement.all(...bindings));
      return { toArray: () => rows };
    },
  };
}

/**
 * The store binding the Worker sees, running the same functions the store does on real SQL, and
 * the SQL itself, so a test can read what was kept.
 */
export function createFakeStore() {
  const sql = createSqlStorage();
  createAttemptsTable(sql);
  createConsentsTable(sql);
  /** @type {import("../worker/src/env.js").Store} */
  const store = {
    countRecentFailures: (client, now) => countRecentFailures(sql, client, now),
    recordFailure: (client, now) => recordFailure(sql, client, now),
    recordConsent: (consent) => recordConsent(sql, consent),
    recordOptOut: (phoneNumber, now) => recordOptOut(sql, phoneNumber, now),
    recordOptIn: (phoneNumber) => recordOptIn(sql, phoneNumber),
    readTextingStatus: (phoneNumber) => readTextingStatus(sql, phoneNumber),
  };
  return { binding: { getByName: () => store }, sql };
}
