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
import {
  createPhoneNumbersTable,
  derivePhoneKeys,
  savePhoneNumber,
  writePhoneId,
} from "../worker/src/phone-numbers.js";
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

/** The keys the fake store hides phone numbers with. */
const TEST_PHONE_KEYS = derivePhoneKeys("k".repeat(32));

/**
 * The id the fake store keeps in place of a phone number.
 * @param {string} phoneNumber
 */
export const writeTestPhoneId = (phoneNumber) => writePhoneId(TEST_PHONE_KEYS, phoneNumber);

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
  createPhoneNumbersTable(sql);
  /** @type {import("../worker/src/env.js").Store} */
  const store = {
    beginAttempt: (codeName, address, now) => beginAttempt(sql, codeName, address, now),
    forgetAttempt: (attemptId) => forgetAttempt(sql, attemptId),
    recordConsent: ({ phoneNumber, consentedAt, consentText }) =>
      recordConsent(sql, {
        phoneId: savePhoneNumber(sql, TEST_PHONE_KEYS, phoneNumber),
        consentedAt,
        consentText,
      }),
    recordOptOut: (phoneNumber, now) => recordOptOut(sql, writeTestPhoneId(phoneNumber), now),
    recordOptIn: (phoneNumber) => recordOptIn(sql, writeTestPhoneId(phoneNumber)),
    readTextingStatus: (phoneNumber) => readTextingStatus(sql, writeTestPhoneId(phoneNumber)),
    saveSiriCode: (phoneNumber, codeHash, now) =>
      saveSiriCode(sql, writeTestPhoneId(phoneNumber), codeHash, now),
    isSiriCodeSaved: (codeHash) => isSiriCodeSaved(sql, codeHash),
    forgetSiriCodes: (phoneNumber) => forgetSiriCodes(sql, writeTestPhoneId(phoneNumber)),
    claimIntroduction: (phoneNumber, now) =>
      claimIntroduction(sql, writeTestPhoneId(phoneNumber), now),
    claimConfirmation: (phoneNumber, now) =>
      claimConfirmation(sql, writeTestPhoneId(phoneNumber), now),
    recordWatch: (phoneNumber, sensor, now) =>
      recordWatch(sql, writeTestPhoneId(phoneNumber), sensor, now),
    recordWatchOffer: (phoneNumber, now) =>
      recordWatchOffer(sql, writeTestPhoneId(phoneNumber), now),
    claimWatchOffer: (phoneNumber, now) => claimWatchOffer(sql, writeTestPhoneId(phoneNumber), now),
    releaseConfirmation: (phoneNumber) => releaseConfirmation(sql, writeTestPhoneId(phoneNumber)),
    forgetPhoneNumber: (phoneNumber) => forgetPhoneNumber(sql, writeTestPhoneId(phoneNumber)),
    recordReading: (reading, now) => recordReading(sql, reading, now, DETECTION_SETTINGS),
    readMachineStatus: (sensor, now) => readMachineStatus(sql, sensor, now, DETECTION_SETTINGS),
    readSensorSummaries: (now) => readSensorSummaries(sql, now, DETECTION_SETTINGS),
  };
  return { binding: { getByName: () => store }, store, sql };
}
