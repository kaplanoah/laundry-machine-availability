import test from "node:test";
import assert from "node:assert/strict";
import { isSessionValid, signSession, writeSessionCookie } from "../worker/src/session.js";
import { createSqlStorage } from "./fake-store.js";
import {
  SESSION_SECRET_BYTES,
  createSecretsTable,
  readSessionSecret,
} from "../worker/src/session-secret.js";

const CODE = "c".repeat(16);
const SECRET = new Uint8Array(32).fill(7);
const KEYS = { serverSecret: SECRET, accessCode: CODE };
const NOW = 1_800_000_000_000;

test("a session signed with the access code is valid until it expires", async () => {
  const session = await signSession(KEYS, NOW + 1000);
  assert.equal(await isSessionValid(session, KEYS, NOW), true);
  assert.equal(await isSessionValid(session, KEYS, NOW + 999), true);
  assert.equal(await isSessionValid(session, KEYS, NOW + 1000), false);
});

test("changing the access code ends every session", async () => {
  const session = await signSession(KEYS, NOW + 1000);
  assert.equal(await isSessionValid(session, { ...KEYS, accessCode: "d".repeat(16) }, NOW), false);
});

test("a session needs the store's secret too, so a copied cookie can't test code guesses offline", async () => {
  const session = await signSession(KEYS, NOW + 1000);
  const otherSecret = new Uint8Array(32).fill(8);
  assert.equal(await isSessionValid(session, { ...KEYS, serverSecret: otherSecret }, NOW), false);
});

test("a changed or made-up session isn't accepted", async () => {
  const session = await signSession(KEYS, NOW + 1000);
  const [, signature] = session.split(".");
  assert.equal(await isSessionValid(`${NOW + 99_999}.${signature}`, KEYS, NOW), false);
  const flipped = signature.startsWith("A") ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;
  assert.equal(await isSessionValid(`${NOW + 1000}.${flipped}`, KEYS, NOW), false);
  for (const junk of [null, "", "abc", `${NOW + 1000}.`, `${NOW + 1000}.${"!".repeat(43)}`]) {
    assert.equal(await isSessionValid(junk, KEYS, NOW), false, String(junk));
  }
});

test("the cookie is for this site only, over HTTPS, and out of scripts' reach", () => {
  assert.equal(
    writeSessionCookie("1.abc"),
    "__Host-session=1.abc; Max-Age=15552000; Path=/; Secure; HttpOnly; SameSite=Lax",
  );
});

test("the session secret is made once, at full size, and then kept", () => {
  const sql = createSqlStorage();
  createSecretsTable(sql);
  let made = 0;
  /** @param {number} length */
  const createBytes = (length) => {
    made += 1;
    return new Uint8Array(length).fill(made);
  };
  const first = readSessionSecret(sql, createBytes);
  assert.equal(first.length, SESSION_SECRET_BYTES);
  assert.deepEqual(readSessionSecret(sql, createBytes), first);
});
