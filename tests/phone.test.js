import test from "node:test";
import assert from "node:assert/strict";
import { normalizeUsPhoneNumber } from "../worker/src/phone.js";

test("reads the usual ways of typing a US number", () => {
  for (const typed of [
    "(212) 555-0123",
    "212-555-0123",
    "2125550123",
    "+1 212 555 0123",
    "1.212.555.0123",
  ]) {
    assert.equal(normalizeUsPhoneNumber(typed), "+12125550123", typed);
  }
});

test("refuses what isn't a US number", () => {
  for (const typed of [
    "",
    "555-0123",
    "112-555-0123",
    "212-055-0123",
    "+44 20 7946 0958",
    "212-555-0123 x5",
    "21255501234",
  ]) {
    assert.equal(normalizeUsPhoneNumber(typed), null, typed);
  }
});
