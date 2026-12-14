import test from "node:test";
import assert from "node:assert/strict";
import {
  groupClientAddress,
  hashClientAddress,
  isAccessCodeCorrect,
  readAccessCode,
} from "../worker/src/access.js";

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

test("hashes a client's address the same way with one key, and never returns it", async () => {
  const key = "k".repeat(64);
  const hash = await hashClientAddress("203.0.113.7", key);
  assert.equal(hash, await hashClientAddress("203.0.113.7", key));
  assert.notEqual(hash, await hashClientAddress("203.0.113.8", key));
  assert.notEqual(hash, await hashClientAddress("203.0.113.7", "j".repeat(64)));
  assert.doesNotMatch(hash, /203/);
});

test("groups an IPv6 address by its first 64 bits", () => {
  assert.equal(groupClientAddress("203.0.113.7"), "203.0.113.7");
  assert.equal(groupClientAddress("2001:db8:85a3:12:1:2:3:4"), "2001:db8:85a3:12::/64");
  assert.equal(groupClientAddress("2001:0DB8:0000:0012::9"), "2001:db8:0:12::/64");
  assert.equal(groupClientAddress("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(groupClientAddress("::1"), "0:0:0:0::/64");
});
