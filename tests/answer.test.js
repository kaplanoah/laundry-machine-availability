import test from "node:test";
import assert from "node:assert/strict";
import { answerRequest } from "../worker/src/answer.js";
import { MAX_FAILED_ATTEMPTS, FAILURE_WINDOW_MS } from "../worker/src/attempts.js";
import { createFakeClaude } from "./fake-claude.js";
import { createFakeStore, writeTestPhoneId } from "./fake-store.js";
import { createSensorReading } from "./sensor-reading-fixture.js";
import { TWILIO_SENDER_ENV, createFakeFetch } from "./twilio-sender.js";

const ACCESS_CODE = "c".repeat(16);
const NOW = 1_000_000;

function createEnv() {
  return {
    ACCESS_CODE,
    BRAND_NAME: "Alex Sample",
    CONTACT_EMAIL: "help@example.com",
    STORE: createFakeStore().binding,
  };
}

/**
 * @param {string} path
 * @param {{ code?: string, method?: string, address?: string }} [options]
 */
function createRequest(path, { code, method = "GET", address = "203.0.113.7" } = {}) {
  /** @type {Record<string, string>} */
  const headers = { "CF-Connecting-IP": address };
  if (code !== undefined) headers.Authorization = `Bearer ${code}`;
  return new Request(`https://example.com${path}`, { method, headers });
}

test("answers the status with the right access code", async () => {
  const response = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    createEnv(),
    NOW,
  );
  assert.equal(response.status, 200);
  assert.match(await response.text(), /^The sensor hasn't reported yet/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("lets Claude word the status for Siri, and keeps the fixed wording if Claude's fails", async () => {
  const env = { ...createEnv(), ANTHROPIC_API_KEY: "7".repeat(32) };
  const request = () => createRequest("/status", { code: ACCESS_CODE });
  const phrased = "The washing machine's status is unknown, since the sensor hasn't reported yet.";
  const good = createFakeClaude(phrased);
  assert.equal(await (await answerRequest(request(), env, NOW, good.fetcher)).text(), phrased);
  assert.match(good.requests[0].body.messages[0].content, /No question was given/);
  const bad = createFakeClaude("The washer is free.");
  const fallback = await (await answerRequest(request(), env, NOW, bad.fetcher)).text();
  assert.match(fallback, /^The sensor hasn't reported yet/);
});

test("refuses the status without an access code or with a wrong one", async () => {
  const env = createEnv();
  const missing = await answerRequest(createRequest("/status"), env, NOW);
  const wrong = await answerRequest(createRequest("/status", { code: "guess" }), env, NOW);
  assert.equal(missing.status, 401);
  assert.equal(wrong.status, 401);
  assert.match(await missing.text(), /^Send the access code as an Authorization: Bearer header/);
  const wrongText = await wrong.text();
  assert.match(wrongText, /^That code isn't right\. Sign up again/);
  assert.doesNotMatch(wrongText, /Washer/);
});

test("holds off a client after too many wrong codes, even with the right one", async () => {
  const env = createEnv();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    await answerRequest(createRequest("/status", { code: "guess" }), env, NOW);
  }
  const held = await answerRequest(createRequest("/status", { code: ACCESS_CODE }), env, NOW);
  assert.equal(held.status, 429);
  assert.equal(held.headers.get("Retry-After"), String(FAILURE_WINDOW_MS / 1000));

  const otherClient = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE, address: "198.51.100.2" }),
    env,
    NOW,
  );
  assert.equal(otherClient.status, 200);

  const later = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    env,
    NOW + FAILURE_WINDOW_MS,
  );
  assert.equal(later.status, 200);
});

test("parallel wrong codes get no more checks than the limit allows", async () => {
  const env = createEnv();
  const responses = await Promise.all(
    Array.from({ length: 200 }, () =>
      answerRequest(createRequest("/status", { code: "guess" }), env, NOW),
    ),
  );
  const checked = responses.filter((response) => response.status === 401).length;
  assert.equal(checked, MAX_FAILED_ATTEMPTS);
  assert.equal(responses.length - checked, 200 - MAX_FAILED_ATTEMPTS);
});

test("counts every address in one IPv6 /64 as one client", async () => {
  const env = createEnv();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    const address = `2001:db8:1:2::${attempt + 1}`;
    await answerRequest(createRequest("/status", { code: "guess", address }), env, NOW);
  }
  const held = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE, address: "2001:db8:1:2:ffff::9" }),
    env,
    NOW,
  );
  assert.equal(held.status, 429);
});

test("refuses to run with an access code shorter than the minimum", async () => {
  const response = await answerRequest(
    createRequest("/status", { code: "s".repeat(15) }),
    { ...createEnv(), ACCESS_CODE: "s".repeat(15) },
    NOW,
  );
  assert.equal(response.status, 503);
  assert.match(await response.text(), /16 characters/);
});

test("says how to set up a Worker that has no access code", async () => {
  const response = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    { STORE: createFakeStore().binding },
    NOW,
  );
  assert.equal(response.status, 503);
  assert.match(await response.text(), /README/);
});

test("answers health without a code, saying only whether each sensor reports and its battery", async () => {
  const fake = createFakeStore();
  const env = { ...createEnv(), STORE: fake.binding };
  const empty = await answerRequest(createRequest("/health"), env, NOW);
  assert.equal(empty.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await empty.json(), { ok: true, sensors: [] });
  fake.store.recordReading(createSensorReading(), NOW);
  const response = await answerRequest(createRequest("/health"), env, NOW + 1000);
  assert.deepEqual(await response.json(), {
    ok: true,
    sensors: [{ sensor: "washer", reporting: true, batteryLow: false, batteryCharged: true }],
  });
});

test("answers health, and nothing else, at unknown paths and methods", async () => {
  const env = createEnv();
  assert.equal((await answerRequest(createRequest("/health"), env, NOW)).status, 200);
  assert.equal((await answerRequest(createRequest("/nothing-here"), env, NOW)).status, 404);
  const post = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE, method: "POST" }),
    env,
    NOW,
  );
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("Allow"), "GET");
});

/**
 * @param {Record<string, string>} fields
 * @param {string} [address]
 */
function createSignUp(fields, address = "203.0.113.7") {
  return new Request("https://example.com/sms", {
    method: "POST",
    headers: { "CF-Connecting-IP": address },
    body: new URLSearchParams(fields),
  });
}

const COMPLETE_SIGN_UP = {
  phone: "(212) 555-0123",
  password: ACCESS_CODE,
  sms_consent: "yes",
  policy_consent: "yes",
};

/** @param {ReturnType<typeof createFakeStore>} store */
function readConsents(store) {
  return store.sql
    .exec("SELECT phone_number, consented_at, consent_text FROM sms_consents")
    .toArray();
}

test("serves the home, privacy, terms and sign-up pages without a code", async () => {
  const env = createEnv();
  for (const [path, title] of [
    ["/", "Laundry Machine Availability"],
    ["/privacy", "Privacy Policy"],
    ["/terms", "Terms &amp; Conditions"],
    ["/sms", "Sign up for washing machine availability texts"],
  ]) {
    const response = await answerRequest(createRequest(path), env, NOW);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("Content-Type") ?? "", /text\/html/);
    assert.match(response.headers.get("Content-Security-Policy") ?? "", /default-src 'none'/);
    assert.equal(response.headers.get("Cache-Control"), "no-store", path);
    assert.ok((await response.text()).includes(`<title>${title}</title>`), path);
  }
});

test("records a complete sign-up with its time and the exact consent words", async () => {
  const store = createFakeStore();
  const env = { ...createEnv(), STORE: store.binding };
  const response = await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<title>You&#39;re signed up<\/title>/);
  const [consent] = readConsents(store);
  assert.equal(consent.phone_number, writeTestPhoneId("+12125550123"));
  assert.equal(consent.consented_at, NOW);
  assert.equal(
    consent.consent_text,
    "I agree to receive text messages answering my questions about whether the washing machine is free. Messages are sent only in reply to texts you send, usually one reply per text, up to a few per day. Message and data rates may apply. Reply STOP to opt out, HELP for help.",
  );
});

test("records nothing when a box is unchecked, the number is wrong, or the code is wrong", async () => {
  const store = createFakeStore();
  const env = { ...createEnv(), STORE: store.binding };
  const incomplete = [
    { ...COMPLETE_SIGN_UP, sms_consent: "" },
    { ...COMPLETE_SIGN_UP, policy_consent: "" },
    { ...COMPLETE_SIGN_UP, phone: "555-0123" },
  ];
  for (const fields of incomplete) {
    const response = await answerRequest(createSignUp(fields), env, NOW);
    assert.equal(response.status, 400);
    assert.match(await response.text(), /class="error"/);
  }
  const wrongCode = await answerRequest(
    createSignUp({ ...COMPLETE_SIGN_UP, password: "guess" }),
    env,
    NOW,
  );
  assert.equal(wrongCode.status, 403);
  assert.deepEqual(readConsents(store), []);
});

test("after signing up, offers a button to text the Worker's number", async () => {
  const env = { ...createEnv(), TEXTING_NUMBER: "(212) 555-0199" };
  const response = await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /href="sms:\+12125550199\?&amp;body=free%20now%3F"/);
});

test("a sign-up gets a text confirming it, and the page says so", async () => {
  const env = { ...createEnv(), ...TWILIO_SENDER_ENV };
  const fake = createFakeFetch();
  const response = await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW, fake.fetcher);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /A text confirming the sign-up is on its way/);
  assert.equal(fake.requests.length, 1);
  assert.equal(new URLSearchParams(String(fake.requests[0].init.body)).get("To"), "+12125550123");
});

test("a sign-up still succeeds when the confirmation text fails or isn't set up", async (context) => {
  context.mock.method(console, "warn", () => {});
  const failing = createFakeFetch(new Error("offline"));
  const withTwilio = { ...createEnv(), ...TWILIO_SENDER_ENV };
  const failed = await answerRequest(
    createSignUp(COMPLETE_SIGN_UP),
    withTwilio,
    NOW,
    failing.fetcher,
  );
  assert.equal(failed.status, 200);
  assert.doesNotMatch(await failed.text(), /on its way/);

  const unused = createFakeFetch();
  const without = await answerRequest(
    createSignUp(COMPLETE_SIGN_UP),
    createEnv(),
    NOW,
    unused.fetcher,
  );
  assert.equal(without.status, 200);
  assert.equal(unused.requests.length, 0);
});

const SHORTCUT_URL = "https://www.icloud.com/shortcuts/0123456789abcdef";

/** @param {string} page */
function readSiriCode(page) {
  return page.match(/id="siri-code">([^<]+)</)?.[1] ?? "";
}

test("a sign-up gets its own Siri setup code, which then answers the status", async () => {
  const env = { ...createEnv(), SHORTCUT_URL };
  const page = await (await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW)).text();
  assert.ok(page.includes(`href="${SHORTCUT_URL}" data-copy="siri-code"`));
  const code = readSiriCode(page);
  assert.match(code, /^\w{4}-\w{4}-\w{4}-\w{4}$/);
  const status = await answerRequest(createRequest("/status", { code }), env, NOW);
  assert.equal(status.status, 200);
  assert.match(await status.text(), /^The sensor hasn't reported yet/);
});

test("signing up again leaves the older Siri code working, and forgetting the number ends both", async () => {
  const env = { ...createEnv(), SHORTCUT_URL, ADMIN_CODE: "a".repeat(16) };
  const signUp = async () =>
    readSiriCode(await (await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW)).text());
  const status = async (/** @type {string} */ code) =>
    (await answerRequest(createRequest("/status", { code }), env, NOW)).status;
  const first = await signUp();
  const second = await signUp();
  assert.equal(await status(first), 200);
  assert.equal(await status(second), 200);
  await env.STORE.getByName().forgetPhoneNumber("+12125550123");
  assert.equal(await status(first), 401);
  assert.equal(await status(second), 401);
  const forgotten = await answerRequest(createRequest("/status", { code: first }), env, NOW);
  assert.match(await forgotten.text(), /^That code isn't right/);
});

test("without a shortcut link, sign-up has no Siri step and makes no code", async () => {
  const store = createFakeStore();
  const env = { ...createEnv(), STORE: store.binding, SHORTCUT_URL: "https://example.com/x" };
  const form = await (await answerRequest(createRequest("/sms"), env, NOW)).text();
  assert.doesNotMatch(form, /Siri/);
  const page = await (await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW)).text();
  assert.doesNotMatch(page, /Siri|siri-code/);
  assert.deepEqual(store.sql.exec("SELECT * FROM siri_setup_codes").toArray(), []);
});

test("signing up again after STOP says to text START", async () => {
  const store = createFakeStore();
  const env = { ...createEnv(), STORE: store.binding, TEXTING_NUMBER: "(212) 555-0199" };
  await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW);
  await store.store.recordOptOut("+12125550123", NOW);
  const page = await (await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW)).text();
  assert.match(page, /Turn texts back on/);
  assert.match(page, /href="sms:\+12125550199\?&amp;body=START"/);
});

test("the setup page loads its script and the Inter font from the site itself", async () => {
  const response = await answerRequest(createSignUp(COMPLETE_SIGN_UP), createEnv(), NOW);
  const policy = response.headers.get("Content-Security-Policy") ?? "";
  assert.match(policy, /script-src 'self'/);
  assert.match(policy, /font-src 'self'/);
  const page = await response.text();
  assert.match(page, /<script src="\/setup\.js" defer><\/script>/);
  assert.match(page, /url\("\/fonts\/inter\.woff2"\)/);
});

test("a missing box shows its own error and keeps everything else that was entered", async () => {
  const response = await answerRequest(
    createSignUp({ ...COMPLETE_SIGN_UP, sms_consent: "" }),
    createEnv(),
    NOW,
  );
  assert.equal(response.status, 400);
  const page = await response.text();
  assert.match(page, /id="phone"[^>]*value="\(212\) 555-0123"/);
  assert.match(page, /id="password"[^>]*value=""/);
  assert.ok(!page.includes(ACCESS_CODE));
  assert.match(page, /<input [^>]*id="policy-consent"[^>]* checked/);
  assert.match(page, /id="sms-consent-error"/);
  assert.equal(page.match(/class="error"/g)?.length, 1);
});

test("a wrong code is cleared and marked, and the rest is kept", async () => {
  const response = await answerRequest(
    createSignUp({ ...COMPLETE_SIGN_UP, password: "guess" }),
    createEnv(),
    NOW,
  );
  assert.equal(response.status, 403);
  const page = await response.text();
  assert.match(page, /id="password"[^>]*value=""[^>]*aria-invalid="true"/);
  assert.match(page, /id="password-error"[^>]*>That access code isn&#39;t right/);
  assert.doesNotMatch(page, /guess/);
  assert.match(page, /<input [^>]*id="sms-consent"[^>]* checked/);
  assert.match(page, /<input [^>]*id="policy-consent"[^>]* checked/);
});

test("answers 400, not a crash, to a sign-up that isn't a form", async () => {
  const request = new Request("https://example.com/sms", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.7" },
    body: JSON.stringify(COMPLETE_SIGN_UP),
  });
  const response = await answerRequest(request, createEnv(), NOW);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /form didn&#39;t arrive|form didn't arrive/);
});

test("sign-up and status share one limit on wrong codes", async () => {
  const env = createEnv();
  for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
    await answerRequest(createSignUp({ ...COMPLETE_SIGN_UP, password: "guess" }), env, NOW);
  }
  const held = await answerRequest(createRequest("/status", { code: ACCESS_CODE }), env, NOW);
  assert.equal(held.status, 429);
  const heldSignUp = await answerRequest(createSignUp(COMPLETE_SIGN_UP), env, NOW);
  assert.equal(heldSignUp.status, 429);
});

test("says how to set up a Worker without a brand name or contact email", async () => {
  const response = await answerRequest(
    createRequest("/privacy"),
    { ACCESS_CODE, STORE: createFakeStore().binding },
    NOW,
  );
  assert.equal(response.status, 503);
  assert.match(await response.text(), /BRAND_NAME/);
});

test("answers the status from the sensor's readings, in the Worker's time zone", async () => {
  const env = { ...createEnv(), TIME_ZONE: "America/Chicago" };
  const store = env.STORE.getByName();
  // The drum turns from 7:40 PM in Chicago.
  const startedAt = Date.UTC(2026, 11, 14, 1, 40);
  for (let at = startedAt; at <= startedAt + 5 * 60_000; at += 30_000) {
    await store.recordReading(
      createSensorReading({ vibration: 50, loudness: -40, light: 100 }),
      at,
    );
  }
  const response = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    env,
    startedAt + 5 * 60_000,
  );
  assert.equal(
    await response.text(),
    "The washing machine is in use. It started at 7:40 PM and a normal cycle ends around 8:40 PM. Longer cycles can run until about 9:10 PM.",
  );
});

test("gives times in UTC when TIME_ZONE isn't a real time zone", async () => {
  const env = { ...createEnv(), TIME_ZONE: "Mars/Olympus" };
  const store = env.STORE.getByName();
  const at = Date.UTC(2026, 11, 14, 1, 40);
  await store.recordReading(createSensorReading({ vibration: 1, loudness: -70, light: 100 }), at);
  const response = await answerRequest(
    createRequest("/status", { code: ACCESS_CODE }),
    env,
    at + 2 * 60 * 60_000,
  );
  assert.match(await response.text(), /since 1:40 AM UTC,/);
});

test("answers by text and Siri only: the old status web page is gone", async () => {
  for (const path of ["/washing-machine", "/washer", "/manifest.webmanifest", "/icon.png"]) {
    const response = await answerRequest(createRequest(path), createEnv(), NOW);
    assert.equal(response.status, 404, path);
  }
});

test("sends a page asked for over plain HTTP to its HTTPS address", async () => {
  const response = await answerRequest(
    new Request("http://example.com/sms?from=qr"),
    createEnv(),
    NOW,
  );
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("Location"), "https://example.com/sms?from=qr");
});

test("refuses anything but reading a page over plain HTTP, and records nothing", async () => {
  const store = createFakeStore();
  const env = { ...createEnv(), STORE: store.binding };
  const request = new Request("http://example.com/sms", {
    method: "POST",
    body: new URLSearchParams(COMPLETE_SIGN_UP),
  });
  const response = await answerRequest(request, env, NOW);
  assert.equal(response.status, 403);
  assert.deepEqual(readConsents(store), []);
});

test("tells browsers to use only HTTPS from then on", async () => {
  for (const path of ["/sms", "/status", "/health"]) {
    const response = await answerRequest(createRequest(path), createEnv(), NOW);
    assert.equal(
      response.headers.get("Strict-Transport-Security"),
      "max-age=31536000; includeSubDomains",
      path,
    );
  }
});
