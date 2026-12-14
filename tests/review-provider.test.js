import test from "node:test";
import assert from "node:assert/strict";
import { selectReviewProvider } from "../scripts/review-provider.js";

const OWNER = { login: "owner" };
const CODEX = { name: "review-provider:codex" };
const CLAUDE = { name: "review-provider:claude" };

test("selects the newest active provider label from the owner", () => {
  const claude = { event: "labeled", actor: OWNER, label: CLAUDE };
  const codex = { event: "labeled", actor: OWNER, label: CODEX };
  assert.equal(selectReviewProvider([claude, codex], OWNER.login, "claude"), "codex");
  const removed = { event: "unlabeled", actor: OWNER, label: CODEX };
  assert.equal(selectReviewProvider([claude, codex, removed], OWNER.login, "codex"), "claude");
});

test("ignores provider changes from other people and validates the default", () => {
  const codex = { event: "labeled", actor: { login: "member" }, label: CODEX };
  assert.equal(selectReviewProvider([codex], OWNER.login, "claude"), "claude");
  assert.equal(selectReviewProvider([], OWNER.login, "codex"), "codex");
  assert.throws(() => selectReviewProvider([], OWNER.login, "other"), /claude or codex/);
});
