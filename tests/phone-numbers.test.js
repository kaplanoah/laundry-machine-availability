import test from "node:test";
import assert from "node:assert/strict";
import {
  claimConfirmation,
  claimIntroduction,
  createConsentsTable,
  recordConsent,
  recordOptOut,
} from "../worker/src/consents.js";
import { createPendingTextsTable, queueTexts } from "../worker/src/pending-texts.js";
import {
  createPhoneNumbersTable,
  derivePhoneKeys,
  encryptPhoneNumbers,
  restorePhoneNumbers,
} from "../worker/src/phone-numbers.js";
import { createSiriCodesTable, saveSiriCode } from "../worker/src/siri-codes.js";
import { createWatchesTable, recordWatch, recordWatchOffer } from "../worker/src/watches.js";
import { createSqlStorage } from "./fake-store.js";

const PHONE = "+12125550123";
const OTHER_PHONE = "+12125550188";
const NOW = 1_800_000_000_000;
const KEYS = derivePhoneKeys("k".repeat(32));

/** A store where one number is in every table that holds numbers, and another only signed up. */
function createFilledStore() {
  const sql = createSqlStorage();
  createConsentsTable(sql);
  createWatchesTable(sql);
  createSiriCodesTable(sql);
  createPendingTextsTable(sql);
  createPhoneNumbersTable(sql);
  for (const phoneNumber of [PHONE, OTHER_PHONE]) {
    recordConsent(sql, { phoneNumber, consentedAt: NOW, consentText: "I agree." });
  }
  recordOptOut(sql, PHONE, NOW);
  claimIntroduction(sql, PHONE, NOW);
  claimConfirmation(sql, PHONE, NOW);
  recordWatch(sql, PHONE, "washer", NOW);
  recordWatchOffer(sql, PHONE, NOW);
  saveSiriCode(sql, PHONE, "hash", NOW);
  queueTexts(sql, [{ phoneNumber: PHONE, body: "Done." }], false, NOW);
  return sql;
}

/**
 * Every row of every table, and which tables have a phone_number column.
 * @param {import("../worker/src/attempts.js").SqlStorage} sql
 */
function readEverything(sql) {
  const tables = sql
    .exec("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .toArray();
  return tables.map(({ name, sql: definition }) => ({
    name,
    hasNumber: String(definition).includes("phone_number TEXT"),
    rows: sql.exec(`SELECT * FROM ${name}`).toArray(),
  }));
}

test("encrypting leaves no readable number in any table, and restoring puts all back", () => {
  const sql = createFilledStore();
  const before = readEverything(sql);
  for (const { name, hasNumber, rows } of before) {
    if (hasNumber) assert.ok(rows.length > 0, `${name} needs a row for this test to cover it`);
  }

  encryptPhoneNumbers(sql, KEYS);
  const encrypted = readEverything(sql);
  assert.doesNotMatch(JSON.stringify(encrypted), /21255501/);
  assert.equal(sql.exec("SELECT * FROM phone_numbers").toArray().length, 2);

  encryptPhoneNumbers(sql, KEYS);
  assert.deepEqual(readEverything(sql), encrypted);

  restorePhoneNumbers(sql, KEYS);
  assert.deepEqual(readEverything(sql), before);
});

test("a readable number written next to its encrypted one joins it", () => {
  const sql = createFilledStore();
  encryptPhoneNumbers(sql, KEYS);
  recordWatch(sql, PHONE, "washer", NOW + 1);
  encryptPhoneNumbers(sql, KEYS);
  const watches = sql.exec("SELECT requested_at FROM sms_watches").toArray();
  assert.deepEqual(watches, [{ requested_at: NOW + 1 }]);
  assert.equal(sql.exec("SELECT * FROM phone_numbers").toArray().length, 2);
});

test("another key restores nothing and loses nothing", () => {
  const sql = createFilledStore();
  encryptPhoneNumbers(sql, KEYS);
  const encrypted = readEverything(sql);
  restorePhoneNumbers(sql, derivePhoneKeys("x".repeat(32)));
  assert.deepEqual(readEverything(sql), encrypted);
});

test("a short key is refused", () => {
  assert.throws(() => derivePhoneKeys("k".repeat(31)), /at least 32 characters/);
});
