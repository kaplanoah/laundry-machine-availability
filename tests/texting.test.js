import test from "node:test";
import assert from "node:assert/strict";
import { findKeyword, writeKeywordReplies, writeStatusReply } from "../worker/src/texting.js";

test("finds a keyword only when it is the whole text, in any case", () => {
  assert.equal(findKeyword("STOP", null), "stop");
  assert.equal(findKeyword(" stop ", null), "stop");
  assert.equal(findKeyword("Unsubscribe", null), "stop");
  assert.equal(findKeyword("start", null), "start");
  assert.equal(findKeyword("Help", null), "help");
  assert.equal(findKeyword("stop please", null), null);
  assert.equal(findKeyword("washer?", null), null);
});

test("trusts Twilio's OptOutType over the text", () => {
  assert.equal(findKeyword("Stop.", "STOP"), "stop");
  assert.equal(findKeyword("washer?", "HELP"), "help");
});

test("opens every message with the brand name", () => {
  const site = { brandName: "Alex Sample", contactEmail: "help@example.com" };
  const replies = writeKeywordReplies(site, "https://example.com");
  for (const reply of [writeStatusReply(site.brandName), ...Object.values(replies)]) {
    assert.match(reply, /^Alex Sample Laundry: /);
  }
});

test("words the keyword replies as the campaign registered them", () => {
  const replies = writeKeywordReplies(
    { brandName: "Alex Sample", contactEmail: "help@example.com" },
    "https://example.com",
  );
  assert.deepEqual(replies, {
    stop: "Alex Sample Laundry: You're unsubscribed and won't get any more replies. To sign up again, visit https://example.com/sms.",
    start:
      "Alex Sample Laundry: You're signed up for washer status replies. Messages are sent only when you text us, up to a few a day. Msg & data rates may apply. Reply HELP for help, STOP to opt out.",
    help: "Alex Sample Laundry: Text any question to get the washer's status. Msg & data rates may apply. Reply STOP to opt out. Help: help@example.com",
  });
});
