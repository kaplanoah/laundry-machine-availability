import test from "node:test";
import assert from "node:assert/strict";
import {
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

test("an issued code works, is kept only as a hash, and a new one replaces it", async () => {
  const { store, sql } = createFakeStore();
  const first = await issueSiriCode(store, PHONE, 1000);
  assert.match(first, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  assert.equal(await isSiriCodeKnown(store, first), true);
  assert.equal(await isSiriCodeKnown(store, first.toLowerCase().replaceAll("-", "")), true);
  const rows = sql.exec("SELECT * FROM siri_codes").toArray();
  assert.equal(rows.length, 1);
  assert.doesNotMatch(JSON.stringify(rows), new RegExp(first.replaceAll("-", "")));

  const second = await issueSiriCode(store, PHONE, 2000);
  assert.notEqual(second, first);
  assert.equal(await isSiriCodeKnown(store, first), false, "signing up again replaces the code");
  assert.equal(await isSiriCodeKnown(store, second), true);
});

test("forgetting a number deletes its code", async () => {
  const { store } = createFakeStore();
  const code = await issueSiriCode(store, PHONE, 1000);
  assert.equal(await store.forgetPhoneNumber(PHONE), 1);
  assert.equal(await isSiriCodeKnown(store, code), false);
});

test("a made-up code isn't known", async () => {
  const { store } = createFakeStore();
  assert.equal(await isSiriCodeKnown(store, "ABCD-EFGH-JKMN-PQRS"), false);
  assert.equal(await isSiriCodeKnown(store, "not a code"), false);
});
