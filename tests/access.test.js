import test from "node:test";
import assert from "node:assert/strict";
import { hashClientAddress, isAccessCodeCorrect, readAccessCode } from "../worker/src/access.js";

test("reads the code from a Bearer header", () => {
  assert.equal(readAccessCode("Bearer open-sesame"), "open-sesame");
  assert.equal(readAccessCode("Bearer  open-sesame "), "open-sesame");
});

test("finds no code without a Bearer header", () => {
  assert.equal(readAccessCode(null), null);
  assert.equal(readAccessCode("Basic b3Blbg=="), null);
  assert.equal(readAccessCode("Bearer "), null);
});

test("accepts only the exact code", async () => {
  assert.equal(await isAccessCodeCorrect("open-sesame", "open-sesame"), true);
  assert.equal(await isAccessCodeCorrect("open-sesamE", "open-sesame"), false);
  assert.equal(await isAccessCodeCorrect("open", "open-sesame"), false);
  assert.equal(await isAccessCodeCorrect("", "open-sesame"), false);
});

test("hashes a client's address the same way every time, and never returns it", async () => {
  const hash = await hashClientAddress("203.0.113.7");
  assert.equal(hash, await hashClientAddress("203.0.113.7"));
  assert.notEqual(hash, await hashClientAddress("203.0.113.8"));
  assert.match(hash, /^[0-9a-f]{64}$/);
});
