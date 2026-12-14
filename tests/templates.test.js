import test from "node:test";
import assert from "node:assert/strict";
import { fillTemplate, listPlaceholders } from "../worker/src/templates.js";

test("lists a template's placeholders in order, repeats included", () => {
  assert.deepEqual(listPlaceholders("From {start} to {long_end}, not {start}."), [
    "start",
    "long_end",
    "start",
  ]);
  assert.deepEqual(listPlaceholders("No facts here."), []);
});

test("fills each placeholder with its fact, or gives null for one without a fact", () => {
  const facts = { start: "7:42 PM", long_end: "9:20 PM" };
  assert.equal(fillTemplate("From {start} to {long_end}.", facts), "From 7:42 PM to 9:20 PM.");
  assert.equal(fillTemplate("Ends {normal_end}.", facts), null);
});
