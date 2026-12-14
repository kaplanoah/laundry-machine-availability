import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { createFakeStore } from "./fake-store.js";

const ACCESS_CODE = "c".repeat(16);
const NOW = 1_800_000_000_000;

function createEnv() {
  return {
    ACCESS_CODE,
    BRAND_NAME: "Alex Sample",
    CONTACT_EMAIL: "help@example.com",
    STORE: createFakeStore().binding,
  };
}

/** @param {string} [cookie] */
function createVisit(cookie) {
  /** @type {Record<string, string>} */
  const headers = { "CF-Connecting-IP": "203.0.113.7" };
  if (cookie !== undefined) headers.Cookie = cookie;
  return new Request("https://example.com/washing-machine", { headers });
}

/** @param {string} code */
function createSignIn(code) {
  return new Request("https://example.com/washing-machine", {
    method: "POST",
    headers: { "CF-Connecting-IP": "203.0.113.7" },
    body: new URLSearchParams({ code }),
  });
}

/**
 * Signs in and returns the cookie the phone would keep.
 * @param {ReturnType<typeof createEnv>} env
 */
async function signIn(env) {
  const response = await answerRequest(createSignIn(ACCESS_CODE), env, NOW);
  return String(response.headers.get("Set-Cookie")).split(";")[0];
}

test("asks for the access code before showing anything about the washer", async () => {
  const response = await answerRequest(createVisit(), createEnv(), NOW);
  assert.equal(response.status, 200);
  const page = await response.text();
  assert.match(page, /<input type="password" id="code" name="code"/);
  assert.doesNotMatch(page, /class="status"|reported|busy|finished/);
  assert.match(page, /<link rel="manifest" href="\/manifest.webmanifest">/);
});

test("a wrong code gets a plain error and no cookie", async () => {
  const response = await answerRequest(createSignIn("guess"), createEnv(), NOW);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.match(await response.text(), /That access code isn&#39;t right/);
});

test("the right code signs the phone in and sends it back to the page", async () => {
  const response = await answerRequest(createSignIn(ACCESS_CODE), createEnv(), NOW);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/washing-machine");
  assert.match(
    String(response.headers.get("Set-Cookie")),
    /^__Host-session=\d+\.[\w-]{43}; Max-Age=\d+; Path=\/; Secure; HttpOnly; SameSite=Lax$/,
  );
});

test("a signed-in phone sees the status, never cached and never reloading on its own", async () => {
  const env = createEnv();
  const cookie = await signIn(env);
  const response = await answerRequest(createVisit(`other=1; ${cookie}`), env, NOW + 1000);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const page = await response.text();
  assert.match(page, /<p class="status" role="status">The sensor hasn&#39;t reported yet/);
  assert.match(page, /Checked at /);
  assert.doesNotMatch(page, /http-equiv="refresh"/);
});

test("changing the access code signs every phone out", async () => {
  const env = createEnv();
  const cookie = await signIn(env);
  const changed = { ...env, ACCESS_CODE: "d".repeat(16) };
  const page = await (await answerRequest(createVisit(cookie), changed, NOW)).text();
  assert.match(page, /type="password"/);
});

test("serves the home-screen manifest and icon", async () => {
  const manifest = await answerRequest(
    new Request("https://example.com/manifest.webmanifest"),
    createEnv(),
    NOW,
  );
  assert.equal(manifest.headers.get("Content-Type"), "application/manifest+json");
  const parsed = await manifest.json();
  assert.equal(parsed.start_url, "/washing-machine");
  assert.equal(parsed.display, "standalone");
  const icon = await answerRequest(new Request("https://example.com/icon.png"), createEnv(), NOW);
  const bytes = new Uint8Array(await icon.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});

test("a Worker with no access code says the washer page isn't open yet", async () => {
  const env = { ...createEnv(), ACCESS_CODE: undefined };
  const response = await answerRequest(createSignIn("anything"), env, NOW);
  assert.equal(response.status, 503);
  const page = await response.text();
  assert.match(page, /The washing machine page isn&#39;t open yet/);
  assert.doesNotMatch(page, /Sign-up/);
});

test("the old /washer address sends home-screen icons and bookmarks to the new page", async () => {
  const response = await answerRequest(new Request("https://example.com/washer"), createEnv(), NOW);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("Location"), "/washing-machine");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
