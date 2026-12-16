// The Worker never logs a phone number or a text's words. Rather than trust each log line to
// leave them out, every log call must be fixed words, with only the values below filled in.
import assert from "node:assert/strict";
import test from "node:test";
import { readTextFiles } from "./repo-files.js";

const WORKER_SOURCE = /^worker\/.*\.[cm]?js$/;

/** Values a log line may fill in: an HTTP status, or an error's kind (never its message). */
const LOGGABLE_VALUES = new Set(["response.status", "describeError(error)"]);

/**
 * The arguments of each console call in a file's text.
 * @param {string} text
 */
function listLogArguments(text) {
  return [...text.matchAll(/\bconsole\s*\.\s*\w+\s*\(/g)].map((match) => {
    const start = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < text.length) {
      if (text[end] === "(") depth += 1;
      if (text[end] === ")") depth -= 1;
      end += 1;
    }
    return text
      .slice(start, end - 1)
      .trim()
      .replace(/,$/, "")
      .trim();
  });
}

/**
 * Why a log call's arguments could carry private words, or null if they can't.
 * @param {string} argument
 */
function describeLogProblem(argument) {
  if (/^"[^"\\]*"$/.test(argument)) return null;
  if (!/^`[^`]*`$/.test(argument)) return "log only fixed words, as one string";
  const values = [...argument.matchAll(/\$\{([^}]*)\}/g)].map(([, value]) => value.trim());
  const unknown = values.filter((value) => !LOGGABLE_VALUES.has(value));
  return unknown.length === 0 ? null : `logs ${unknown.join(", ")}, which could be private`;
}

test("worker logs hold only fixed words, a status, or an error's kind", () => {
  const problems = readTextFiles()
    .filter(({ path }) => WORKER_SOURCE.test(path))
    .flatMap(({ path, text }) =>
      listLogArguments(text).flatMap((argument) => {
        const problem = describeLogProblem(argument);
        return problem ? [`${path}: ${problem}: ${argument}`] : [];
      }),
    );
  assert.deepEqual(problems, []);
});

test("refuses logs of a phone number, a text's words, an error's message, or extra arguments", () => {
  assert.equal(describeLogProblem('"Twilio did not confirm."'), null);
  assert.equal(describeLogProblem("`Rejected: HTTP ${response.status}.`"), null);
  assert.match(describeLogProblem("`Texted ${phoneNumber}`") ?? "", /phoneNumber/);
  assert.match(describeLogProblem("`Got ${body}`") ?? "", /body/);
  assert.match(describeLogProblem("error.message") ?? "", /fixed words/);
  assert.match(describeLogProblem('"Failed:", error') ?? "", /fixed words/);
  assert.deepEqual(listLogArguments('console.warn("a (b)");\nconsole.error(`c ${d(e)}`, f);'), [
    '"a (b)"',
    "`c ${d(e)}`, f",
  ]);
});
