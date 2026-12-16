import assert from "node:assert/strict";
import test from "node:test";
import { writeStepNumber } from "../worker/src/step-numbers.js";

test("each step number is drawn with its viewBox fitted to the digit, sized in em", () => {
  const one = writeStepNumber(1);
  assert.match(one, /^<svg class="step-number" data-font-glyph="inter" aria-hidden="true"/);
  assert.match(one, /viewBox="0 0 623 1490" width="0\.3042em" height="0\.7275em"/);
  assert.match(one, /fill="currentColor"><path d="M623 0V1490H358/);
  assert.match(writeStepNumber(3), /viewBox="0 0 1092 1530"/);
});

test("refuses a step number it has no drawing for", () => {
  assert.throws(() => writeStepNumber(0), RangeError);
  assert.throws(() => writeStepNumber(4), RangeError);
});
