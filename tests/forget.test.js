import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { writeForgetResult, writeSiriResetResult } from "../worker/src/forget.js";
import {
  claimConfirmation,
  claimIntroduction,
  recordConsent,
  recordOptOut,
} from "../worker/src/consents.js";
import { isSiriCodeKnown, issueSiriCode } from "../worker/src/siri-codes.js";
import { createFakeStore, writeTestPhoneId } from "./fake-store.js";

const ACCESS_CODE = "c".repeat(16);
const ADMIN_CODE = "a".repeat(16);
const NOW = 1_000_000;
const PHONE = "+12125550123";
const PHONE_ID = writeTestPhoneId(PHONE);
const OTHER_PHONE_ID = writeTestPhoneId("+12125550188");

function createSetup() {
  const store = createFakeStore();
  recordConsent(store.sql, { phoneId: PHONE_ID, consentedAt: NOW, consentText: "I agree." });
  recordConsent(store.sql, { phoneId: PHONE_ID, consentedAt: NOW + 1, consentText: "I agree." });
  recordOptOut(store.sql, PHONE_ID, NOW + 2);
  recordConsent(store.sql, {
    phoneId: OTHER_PHONE_ID,
    consentedAt: NOW,
    consentText: "I agree.",
  });
  const env = {
    ACCESS_CODE,
    ADMIN_CODE,
    BRAND_NAME: "Alex Sample",
    CONTACT_EMAIL: "help@example.com",
    STORE: store.binding,
  };
  return { env, store };
}

/**
 * @param {string | undefined} code
 * @param {string} phone
 * @param {string} [path]
 */
function createForget(code, phone, path = "/admin/forget") {
  /** @type {Record<string, string>} */
  const headers = { "CF-Connecting-IP": "203.0.113.7" };
  if (code !== undefined) headers.Authorization = `Bearer ${code}`;
  return new Request(`https://example.com${path}`, {
    method: "POST",
    headers,
    body: new URLSearchParams({ phone }),
  });
}

/** @param {ReturnType<typeof createFakeStore>} store */
function readPhoneIds(store) {
  return store.sql
    .exec(
      "SELECT phone_number FROM sms_consents UNION ALL SELECT phone_number FROM sms_opt_outs UNION ALL SELECT phone_number FROM sms_introductions UNION ALL SELECT phone_number FROM sms_confirmations",
    )
    .toArray()
    .map((row) => row.phone_number);
}

test("the admin code deletes every record of a number, and only that number", async () => {
  const { env, store } = createSetup();
  claimIntroduction(store.sql, PHONE_ID, NOW);
  claimConfirmation(store.sql, PHONE_ID, NOW);
  const response = await answerRequest(createForget(ADMIN_CODE, "(212) 555-0123"), env, NOW);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Deleted 5 records/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(readPhoneIds(store), [OTHER_PHONE_ID]);

  const again = await answerRequest(createForget(ADMIN_CODE, "212-555-0123"), env, NOW);
  assert.match(await again.text(), /Nothing was kept/);
});

test("the household's access code, a wrong code, or none deletes nothing", async () => {
  const { env, store } = createSetup();
  for (const code of [ACCESS_CODE, "guess", undefined]) {
    const response = await answerRequest(createForget(code, PHONE), env, NOW);
    assert.equal(response.status, 401, String(code));
  }
  assert.equal(readPhoneIds(store).length, 4);
});

test("refuses until the owner sets an admin code of the minimum length", async () => {
  const { env, store } = createSetup();
  for (const ADMIN of [undefined, "a".repeat(15)]) {
    const response = await answerRequest(
      createForget(ADMIN, PHONE),
      { ...env, ADMIN_CODE: ADMIN },
      NOW,
    );
    assert.equal(response.status, 503);
    assert.match(await response.text(), /ADMIN_CODE/);
  }
  assert.equal(readPhoneIds(store).length, 4);
});

test("asks for a phone number it can read", async () => {
  const { env } = createSetup();
  const response = await answerRequest(createForget(ADMIN_CODE, "not a number"), env, NOW);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /phone/);
});

test("tells the owner how many records a deletion removed", () => {
  assert.equal(writeForgetResult(0), "Nothing was kept for that number.");
  assert.match(writeForgetResult(1), /^Deleted 1 record for/);
  assert.match(writeForgetResult(3), /^Deleted 3 records for/);
});

test("the admin code resets a number's Siri codes and leaves its sign-up and texts", async () => {
  const { env, store } = createSetup();
  const first = await issueSiriCode(store.store, PHONE, NOW);
  const second = await issueSiriCode(store.store, PHONE, NOW + 1);
  const other = await issueSiriCode(store.store, "+12125550188", NOW);
  const reset = (/** @type {string | undefined} */ code) =>
    answerRequest(createForget(code, "212-555-0123", "/admin/reset-siri"), env, NOW);

  const response = await reset(ADMIN_CODE);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /^Turned off 2 Siri setup codes/);
  assert.equal(await isSiriCodeKnown(store.store, first), false);
  assert.equal(await isSiriCodeKnown(store.store, second), false);
  assert.equal(await isSiriCodeKnown(store.store, other), true);
  assert.equal(readPhoneIds(store).length, 4, "sign-ups and opt-outs stay");

  assert.match(await (await reset(ADMIN_CODE)).text(), /no Siri setup codes/);
});

test("only the admin code resets Siri codes", async () => {
  const { env, store } = createSetup();
  const code = await issueSiriCode(store.store, PHONE, NOW);
  for (const tried of [ACCESS_CODE, code, "guess", undefined]) {
    const response = await answerRequest(createForget(tried, PHONE, "/admin/reset-siri"), env, NOW);
    assert.equal(response.status, 401, String(tried));
  }
  assert.equal(await isSiriCodeKnown(store.store, code), true);
});

test("tells the owner how many Siri codes a reset turned off", () => {
  assert.equal(writeSiriResetResult(0), "That number has no Siri setup codes.");
  assert.match(writeSiriResetResult(1), /^Turned off 1 Siri setup code for/);
  assert.match(writeSiriResetResult(3), /^Turned off 3 Siri setup codes for/);
});
