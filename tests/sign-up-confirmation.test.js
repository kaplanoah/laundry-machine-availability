import test from "node:test";
import assert from "node:assert/strict";
import { CONFIRMATION_GAP_MS } from "../worker/src/consents.js";
import { confirmSignUp } from "../worker/src/sign-up-confirmation.js";
import { readTwilioSender } from "../worker/src/twilio-send.js";
import { createFakeStore } from "./fake-store.js";
import { TWILIO_SENDER_ENV, createFakeFetch } from "./twilio-sender.js";

const SITE = { brandName: "Alex Sample", contactEmail: "help@example.com" };
const PHONE = "+12125550123";
const NOW = 1_000_000;
const SENDER = readTwilioSender(/** @type {any} */ (TWILIO_SENDER_ENV));

/** @param {number | Error} [answer] */
function createSetup(answer) {
  const { store } = createFakeStore();
  const fake = createFakeFetch(answer);
  /** @param {number} now */
  const confirm = (now) =>
    confirmSignUp({
      store,
      sender: SENDER,
      fetcher: fake.fetcher,
      site: SITE,
      phoneNumber: PHONE,
      now,
    });
  return { store, fake, confirm };
}

test("texts the campaign's START confirmation to the number that signed up", async () => {
  const { fake, confirm } = createSetup();
  assert.equal(await confirm(NOW), true);
  assert.equal(fake.requests.length, 1);
  const sent = Object.fromEntries(new URLSearchParams(String(fake.requests[0].init.body)));
  assert.equal(sent.To, PHONE);
  assert.match(sent.Body, /^Alex Sample's Washing Machine Availability: You're signed up/);
  assert.match(sent.Body, /Reply HELP for help, STOP to opt out\.$/);
});

test("sends at most one confirmation per number a day, however often it signs up", async () => {
  const { fake, confirm } = createSetup();
  await confirm(NOW);
  assert.equal(await confirm(NOW + 1000), false);
  assert.equal(await confirm(NOW + CONFIRMATION_GAP_MS - 1), false);
  assert.equal(fake.requests.length, 1);
  assert.equal(await confirm(NOW + CONFIRMATION_GAP_MS), true);
  assert.equal(fake.requests.length, 2);
});

test("a sent confirmation is the introduction, so the first status reply leaves the name out", async () => {
  const { store, confirm } = createSetup();
  await confirm(NOW);
  assert.equal(await store.claimIntroduction(PHONE, NOW + 1), false);
});

test("if the confirmation can't be sent, the first status reply still names the brand", async (context) => {
  context.mock.method(console, "warn", () => {});
  const { store, confirm } = createSetup(500);
  assert.equal(await confirm(NOW), false);
  assert.equal(await store.claimIntroduction(PHONE, NOW + 1), true);
});

test("a failed confirmation doesn't use up the day's, so signing up again tries again", async (context) => {
  context.mock.method(console, "warn", () => {});
  const { store } = createFakeStore();
  /**
   * @param {ReturnType<typeof createFakeFetch>} fake
   * @param {number} now
   */
  const confirm = (fake, now) =>
    confirmSignUp({
      store,
      sender: SENDER,
      fetcher: fake.fetcher,
      site: SITE,
      phoneNumber: PHONE,
      now,
    });
  assert.equal(await confirm(createFakeFetch(503), NOW), false);
  const retry = createFakeFetch();
  assert.equal(await confirm(retry, NOW + 1000), true);
  assert.equal(retry.requests.length, 1);
});

test("sends nothing when the Worker has no Twilio API key", async () => {
  const { store } = createFakeStore();
  const fake = createFakeFetch();
  const sent = await confirmSignUp({
    store,
    sender: null,
    fetcher: fake.fetcher,
    site: SITE,
    phoneNumber: PHONE,
    now: NOW,
  });
  assert.equal(sent, false);
  assert.equal(fake.requests.length, 0);
  assert.equal(await store.claimConfirmation(PHONE, NOW), true);
});
