import { DatabaseSync } from "node:sqlite";
import { beginAttempt, createAttemptsTable, forgetAttempt } from "../worker/src/attempts.js";
import {
  createConsentsTable,
  forgetPhoneNumber,
  readTextingStatus,
  claimConfirmation,
  claimIntroduction,
  releaseConfirmation,
  recordConsent,
  recordOptIn,
  recordOptOut,
} from "../worker/src/consents.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import { createReadingsTables, readMachineStatus, recordReading } from "../worker/src/readings.js";
import { createAlertsTable, readSensorSummaries } from "../worker/src/health.js";
import {
  createSiriCodesTable,
  forgetSiriCodes,
  isSiriCodeSaved,
  saveSiriCode,
} from "../worker/src/siri-codes.js";
import {
  claimWatchOffer,
  createWatchesTable,
  recordWatch,
  recordWatchOffer,
} from "../worker/src/watches.js";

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
      // Plain objects, like the rows a Durable Object returns.
      const rows = statement.all(...bindings).map((row) => ({ ...row }));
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
  createReadingsTables(sql);
  createWatchesTable(sql);
  createAlertsTable(sql);
  createSiriCodesTable(sql);
  /** @type {import("../worker/src/env.js").Store} */
  const store = {
    beginAttempt: (codeName, address, now) => beginAttempt(sql, codeName, address, now),
    forgetAttempt: (attemptId) => forgetAttempt(sql, attemptId),
    recordConsent: (consent) => recordConsent(sql, consent),
    recordOptOut: (phoneNumber, now) => recordOptOut(sql, phoneNumber, now),
    recordOptIn: (phoneNumber) => recordOptIn(sql, phoneNumber),
    readTextingStatus: (phoneNumber) => readTextingStatus(sql, phoneNumber),
    saveSiriCode: (phoneNumber, codeHash, now) => saveSiriCode(sql, phoneNumber, codeHash, now),
    isSiriCodeSaved: (codeHash) => isSiriCodeSaved(sql, codeHash),
    forgetSiriCodes: (phoneNumber) => forgetSiriCodes(sql, phoneNumber),
    claimIntroduction: (phoneNumber, now) => claimIntroduction(sql, phoneNumber, now),
    claimConfirmation: (phoneNumber, now) => claimConfirmation(sql, phoneNumber, now),
    recordWatch: (phoneNumber, sensor, now) => recordWatch(sql, phoneNumber, sensor, now),
    recordWatchOffer: (phoneNumber, now) => recordWatchOffer(sql, phoneNumber, now),
    claimWatchOffer: (phoneNumber, now) => claimWatchOffer(sql, phoneNumber, now),
    releaseConfirmation: (phoneNumber) => releaseConfirmation(sql, phoneNumber),
    forgetPhoneNumber: (phoneNumber) => forgetPhoneNumber(sql, phoneNumber),
    recordReading: (reading, now) => recordReading(sql, reading, now, DETECTION_SETTINGS),
    readMachineStatus: (sensor, now) => readMachineStatus(sql, sensor, now, DETECTION_SETTINGS),
    readSensorSummaries: (now) => readSensorSummaries(sql, now, DETECTION_SETTINGS),
  };
  return { binding: { getByName: () => store }, store, sql };
}
