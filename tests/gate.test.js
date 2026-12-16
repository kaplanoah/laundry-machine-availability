import test from "node:test";
import assert from "node:assert/strict";
import { MAX_FAILED_ATTEMPTS } from "../worker/src/attempts.js";
import { checkCode } from "../worker/src/gate.js";
import { createFakeStore } from "./fake-store.js";

const EXPECTED_CODE = "e".repeat(16);
const NOW = 1_000_000;

/** @param {Partial<import("../worker/src/gate.js").CodeAttempt>} [overrides] */
function createAttempt(overrides = {}) {
  return /** @type {import("../worker/src/gate.js").CodeAttempt} */ ({
    codeName: "ACCESS_CODE",
    code: EXPECTED_CODE,
    expectedCode: EXPECTED_CODE,
    address: "203.0.113.7",
    store: createFakeStore().store,
    now: NOW,
    ...overrides,
  });
}

test("allows the expected code and forgets the attempt", async () => {
  const fake = createFakeStore();
  const { store } = fake;
  assert.equal(await checkCode(createAttempt({ store })), "allowed");
  assert.equal(fake.sql.exec("SELECT * FROM failed_attempts").toArray().length, 0);
});

test("refuses a wrong code, and tells a missing one apart", async () => {
  assert.equal(await checkCode(createAttempt({ code: "guess" })), "wrong-code");
  assert.equal(await checkCode(createAttempt({ code: null })), "no-code");
});

test("counts a missing code against the limit like a wrong one", async () => {
  const store = createFakeStore().store;
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    await checkCode(createAttempt({ code: null, store }));
  }
  assert.equal(await checkCode(createAttempt({ store })), "held-off");
});

test("is not set up without an expected code long enough to resist guessing", async () => {
  assert.equal(await checkCode(createAttempt({ expectedCode: undefined })), "not-set-up");
  assert.equal(await checkCode(createAttempt({ expectedCode: "s".repeat(15) })), "not-set-up");
});

test("holds off an address after too many wrong codes, even with the right one", async () => {
  const store = createFakeStore().store;
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    await checkCode(createAttempt({ code: "guess", store }));
  }
  assert.equal(await checkCode(createAttempt({ store })), "held-off");
  assert.equal(await checkCode(createAttempt({ store, address: "198.51.100.2" })), "allowed");
});

test("allows someone's own code, and counts wrong ones against the same limit", async () => {
  const store = createFakeStore().store;
  const isPersonalCode = async (/** @type {string} */ code) => code === "PERSONAL";
  assert.equal(
    await checkCode(createAttempt({ code: "PERSONAL", store, isPersonalCode })),
    "allowed",
  );
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    assert.equal(
      await checkCode(createAttempt({ code: "guess", store, isPersonalCode })),
      "wrong-code",
    );
  }
  assert.equal(
    await checkCode(createAttempt({ code: "PERSONAL", store, isPersonalCode })),
    "held-off",
  );
});
