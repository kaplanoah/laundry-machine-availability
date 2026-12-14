import test from "node:test";
import assert from "node:assert/strict";
import { isSessionValid, signSession, writeSessionCookie } from "../worker/src/session.js";

const CODE = "c".repeat(16);
const NOW = 1_800_000_000_000;

test("a session signed with the access code is valid until it expires", async () => {
  const session = await signSession(CODE, NOW + 1000);
  assert.equal(await isSessionValid(session, CODE, NOW), true);
  assert.equal(await isSessionValid(session, CODE, NOW + 999), true);
  assert.equal(await isSessionValid(session, CODE, NOW + 1000), false);
});

test("changing the access code ends every session", async () => {
  const session = await signSession(CODE, NOW + 1000);
  assert.equal(await isSessionValid(session, "d".repeat(16), NOW), false);
});

test("a changed or made-up session isn't accepted", async () => {
  const session = await signSession(CODE, NOW + 1000);
  const [, signature] = session.split(".");
  assert.equal(await isSessionValid(`${NOW + 99_999}.${signature}`, CODE, NOW), false);
  const flipped = signature.startsWith("A") ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;
  assert.equal(await isSessionValid(`${NOW + 1000}.${flipped}`, CODE, NOW), false);
  for (const junk of [null, "", "abc", `${NOW + 1000}.`, `${NOW + 1000}.${"!".repeat(43)}`]) {
    assert.equal(await isSessionValid(junk, CODE, NOW), false, String(junk));
  }
});

test("the cookie is for this site only, over HTTPS, and out of scripts' reach", () => {
  assert.equal(
    writeSessionCookie("1.abc"),
    "__Host-session=1.abc; Max-Age=15552000; Path=/; Secure; HttpOnly; SameSite=Lax",
  );
});
