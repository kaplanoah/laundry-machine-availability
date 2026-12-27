import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptText, encryptText } from "../worker/src/encryption.js";

const key = randomBytes(32);
const place = ["table", "column", "row"];

test("encrypted text opens only with its key, in its place, and unchanged", () => {
  const stored = encryptText("+12125550123", key, place);
  assert.doesNotMatch(stored, /2125550123/);
  assert.equal(decryptText(stored, key, place), "+12125550123");
  assert.equal(decryptText(stored, randomBytes(32), place), null);
  assert.equal(decryptText(stored, key, ["table", "column", "other"]), null);
  assert.equal(decryptText(stored, key, ["table", "columnr", "ow"]), null);
  const bytes = Buffer.from(stored.slice("v1.".length), "base64url");
  for (const index of [0, 15, bytes.length - 1]) {
    const changed = Buffer.from(bytes);
    changed[index] ^= 1;
    assert.equal(decryptText(`v1.${changed.toString("base64url")}`, key, place), null);
  }
});

test("text that isn't encrypted, or is cut short, doesn't open", () => {
  const stored = encryptText("+12125550123", key, place);
  assert.equal(decryptText(stored.slice("v1.".length), key, place), null);
  assert.equal(decryptText(stored.slice(0, 20), key, place), null);
  assert.equal(decryptText("+12125550123", key, place), null);
});

test("the same text never looks the same twice", () => {
  assert.notEqual(encryptText("Yes", key, place), encryptText("Yes", key, place));
});
