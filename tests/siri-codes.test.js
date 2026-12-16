import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SIRI_CODES_PER_NUMBER,
  createSiriCodesTable,
  hashSiriCode,
  isSiriCodeKnown,
  issueSiriCode,
  normalizeSiriCode,
  writeSiriCode,
} from "../worker/src/siri-codes.js";
import { createFakeStore } from "./fake-store.js";

const PHONE = "+12125550123";

test("writes a code in groups of four from Crockford's alphabet", () => {
  const bytes = Uint8Array.from({ length: 16 }, (_, index) => index * 2 + 32);
  // Bytes 32, 34, ... 62 pick every other character from the start of the alphabet.
  assert.equal(writeSiriCode(bytes), "0246-8ACE-GJMP-RTWY");
});

test("reads a code back however it was pasted, and refuses anything else", () => {
  assert.equal(normalizeSiriCode(" abcd-efgh jkmn-pqrs "), "ABCDEFGHJKMNPQRS");
  assert.equal(normalizeSiriCode("ABCD-EFGH-JKMN-PQR"), null, "too short");
  assert.equal(normalizeSiriCode("ABCD-EFGH-JKMN-PQRSS"), null, "too long");
  assert.equal(normalizeSiriCode("ABCD-EFGH-JKMN-PQRU"), null, "U isn't in the alphabet");
  assert.equal(normalizeSiriCode(""), null);
});

test("hashes a code with SHA-256", async () => {
  assert.equal(
    await hashSiriCode("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("an issued code works, is kept only as a hash, and a new one leaves it working", async () => {
  const { store, sql } = createFakeStore();
  const first = await issueSiriCode(store, PHONE, 1000);
  assert.match(first, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  assert.equal(await isSiriCodeKnown(store, first), true);
  assert.equal(await isSiriCodeKnown(store, first.toLowerCase().replaceAll("-", "")), true);
  const rows = sql.exec("SELECT * FROM siri_setup_codes").toArray();
  assert.equal(rows.length, 1);
  assert.doesNotMatch(JSON.stringify(rows), new RegExp(first.replaceAll("-", "")));

  const second = await issueSiriCode(store, PHONE, 2000);
  assert.notEqual(second, first);
  assert.equal(await isSiriCodeKnown(store, first), true, "signing up again keeps older codes");
  assert.equal(await isSiriCodeKnown(store, second), true);
});

test("a number keeps only its newest codes", async () => {
  const { store } = createFakeStore();
  const codes = [];
  for (let index = 0; index <= MAX_SIRI_CODES_PER_NUMBER; index += 1) {
    codes.push(await issueSiriCode(store, PHONE, 1000));
  }
  assert.equal(await isSiriCodeKnown(store, codes[0]), false, "the oldest is dropped");
  for (const code of codes.slice(1)) assert.equal(await isSiriCodeKnown(store, code), true);
  const other = await issueSiriCode(store, "+12125550199", 1000);
  assert.equal(await isSiriCodeKnown(store, codes[1]), true, "another number's code drops none");
  assert.equal(await isSiriCodeKnown(store, other), true);
});

test("codes from the one-per-number table keep working", async () => {
  const { store, sql } = createFakeStore();
  const code = "ABCD-EFGH-JKMN-PQRS";
  sql.exec(
    "CREATE TABLE siri_codes (phone_number TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)",
  );
  sql.exec(
    "INSERT INTO siri_codes VALUES (?, ?, ?)",
    PHONE,
    await hashSiriCode(/** @type {string} */ (normalizeSiriCode(code))),
    1000,
  );
  createSiriCodesTable(sql);
  assert.equal(await isSiriCodeKnown(store, code), true);
  const oldTables = sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'siri_codes'").toArray();
  assert.equal(oldTables.length, 0);
});

test("forgetting a number deletes all its codes", async () => {
  const { store } = createFakeStore();
  const first = await issueSiriCode(store, PHONE, 1000);
  const second = await issueSiriCode(store, PHONE, 2000);
  assert.equal(await store.forgetPhoneNumber(PHONE), 2);
  assert.equal(await isSiriCodeKnown(store, first), false);
  assert.equal(await isSiriCodeKnown(store, second), false);
});

test("a made-up code isn't known", async () => {
  const { store } = createFakeStore();
  assert.equal(await isSiriCodeKnown(store, "ABCD-EFGH-JKMN-PQRS"), false);
  assert.equal(await isSiriCodeKnown(store, "not a code"), false);
});

test("texting STOP stops texts only, and leaves the Siri code working", async () => {
  const { store } = createFakeStore();
  await store.recordConsent({ phoneNumber: PHONE, consentedAt: 1000, consentText: "Agreed." });
  const code = await issueSiriCode(store, PHONE, 1000);
  await store.recordOptOut(PHONE, 2000);
  assert.equal(await store.readTextingStatus(PHONE), "opted-out");
  assert.equal(await isSiriCodeKnown(store, code), true);
});
