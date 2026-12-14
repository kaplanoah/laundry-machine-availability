import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_SIGN_UP } from "../worker/src/sign-up-pages.js";
import { findFormProblems } from "../worker/src/sign-up.js";

const COMPLETE = {
  phoneNumber: "212-555-0123",
  code: "c".repeat(16),
  smsConsent: true,
  policyConsent: true,
};

test("a complete form has no problems", () => {
  assert.deepEqual(findFormProblems(COMPLETE), {});
});

test("names every problem at once, each with its own field", () => {
  assert.deepEqual(Object.keys(findFormProblems(EMPTY_SIGN_UP)), [
    "phoneNumber",
    "code",
    "smsConsent",
    "policyConsent",
  ]);
  assert.deepEqual(findFormProblems({ ...COMPLETE, smsConsent: false }), {
    smsConsent: "Check the box to agree to texts.",
  });
  assert.deepEqual(Object.keys(findFormProblems({ ...COMPLETE, policyConsent: false })), [
    "policyConsent",
  ]);
  assert.deepEqual(Object.keys(findFormProblems({ ...COMPLETE, phoneNumber: "555-0123" })), [
    "phoneNumber",
  ]);
});
