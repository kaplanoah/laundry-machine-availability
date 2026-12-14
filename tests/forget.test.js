import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { writeForgetResult } from "../worker/src/forget.js";
import {
  claimConfirmation,
  claimIntroduction,
  recordConsent,
  recordOptOut,
} from "../worker/src/consents.js";
import { createFakeStore } from "./fake-store.js";

const ACCESS_CODE = "c".repeat(16);
const ADMIN_CODE = "a".repeat(16);
const NOW = 1_000_000;
const PHONE = "+12125550123";

function createSetup() {
  const store = createFakeStore();
  recordConsent(store.sql, { phoneNumber: PHONE, consentedAt: NOW, consentText: "I agree." });
  recordConsent(store.sql, { phoneNumber: PHONE, consentedAt: NOW + 1, consentText: "I agree." });
  recordOptOut(store.sql, PHONE, NOW + 2);
  recordConsent(store.sql, {
    phoneNumber: "+12125550188",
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
 */
function createForget(code, phone) {
  /** @type {Record<string, string>} */
  const headers = { "CF-Connecting-IP": "203.0.113.7" };
  if (code !== undefined) headers.Authorization = `Bearer ${code}`;
  return new Request("https://example.com/admin/forget", {
    method: "POST",
    headers,
    body: new URLSearchParams({ phone }),
  });
}

/** @param {ReturnType<typeof createFakeStore>} store */
function readNumbers(store) {
  return store.sql
    .exec(
      "SELECT phone_number FROM sms_consents UNION ALL SELECT phone_number FROM sms_opt_outs UNION ALL SELECT phone_number FROM sms_introductions UNION ALL SELECT phone_number FROM sms_confirmations",
    )
    .toArray()
    .map((row) => row.phone_number);
}

test("the admin code deletes every record of a number, and only that number", async () => {
  const { env, store } = createSetup();
  claimIntroduction(store.sql, "+12125550123", NOW);
  claimConfirmation(store.sql, "+12125550123", NOW);
  const response = await answerRequest(createForget(ADMIN_CODE, "(212) 555-0123"), env, NOW);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Deleted 5 records/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(readNumbers(store), ["+12125550188"]);

  const again = await answerRequest(createForget(ADMIN_CODE, "212-555-0123"), env, NOW);
  assert.match(await again.text(), /Nothing was kept/);
});

test("the household's access code, a wrong code, or none deletes nothing", async () => {
  const { env, store } = createSetup();
  for (const code of [ACCESS_CODE, "guess", undefined]) {
    const response = await answerRequest(createForget(code, PHONE), env, NOW);
    assert.equal(response.status, 401, String(code));
  }
  assert.equal(readNumbers(store).length, 4);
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
  assert.equal(readNumbers(store).length, 4);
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
