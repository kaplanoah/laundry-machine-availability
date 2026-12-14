import { DatabaseSync } from "node:sqlite";
import { countRecentFailures, createAttemptsTable, recordFailure } from "../worker/src/attempts.js";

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

/** The store binding the Worker sees, backed by the same attempt log the store keeps. */
export function createFakeStore() {
  const sql = createSqlStorage();
  createAttemptsTable(sql);
  /** @type {import("../worker/src/answer.js").AttemptLog} */
  const attempts = {
    countRecentFailures: (client, now) => countRecentFailures(sql, client, now),
    recordFailure: (client, now) => recordFailure(sql, client, now),
  };
  return { getByName: () => attempts };
}
