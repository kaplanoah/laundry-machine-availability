import test from "node:test";
import assert from "node:assert/strict";
import { readTextFiles } from "./repo-files.js";

// The repository is public, so nothing in it may name a real Worker address, the Cloudflare
// account, an access code, or any token or key. Docs and tests use placeholders: `example` for the
// account's workers.dev subdomain, and a run of one character, as "7".repeat(32) writes, for an
// id or a token.

const SUBDOMAIN_PLACEHOLDERS = new Set(["example", "example-subdomain", "<subdomain>"]);

/** @param {string} text */
const isOneCharacterRun = (text) => new Set(text).size === 1;

/**
 * What each pattern finds, and whether a match is a placeholder.
 * @type {{ name: string, pattern: RegExp, isPlaceholder?: (match: RegExpExecArray) => boolean }[]}
 */
const SECRETS = [
  {
    name: "a real workers.dev subdomain",
    pattern: /(?:^|[^\w.-])(?:[a-z0-9-]+\.)?([a-z0-9-]+)\.workers\.dev\b/g,
    isPlaceholder: (match) => SUBDOMAIN_PLACEHOLDERS.has(match[1]),
  },
  {
    name: "a Cloudflare account id or a 32-character key",
    pattern: /(?<![\w/.-])([0-9a-f]{32})(?![\w/.-])/g,
    isPlaceholder: (match) => isOneCharacterRun(match[1]),
  },
  {
    name: "a Cloudflare API token",
    pattern: /\b(?:CLOUDFLARE_API_TOKEN\b["']?\s*[=:]\s*|Bearer\s+)["'`]?([A-Za-z0-9_-]{40})\b/g,
    isPlaceholder: (match) => isOneCharacterRun(match[1]),
  },
  {
    name: "an access code",
    pattern: /\bACCESS_CODE\b["']?\s*[=:]\s*["'`]([^"'`\s]{8,})/g,
    isPlaceholder: (match) => isOneCharacterRun(match[1]),
  },
  {
    name: "a Twilio account or key id",
    pattern: /\b(?:AC|SK)([0-9a-f]{32})\b/g,
    isPlaceholder: (match) => isOneCharacterRun(match[1]),
  },
  {
    name: "a GitHub token",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/g,
  },
  {
    name: "an Anthropic API key",
    pattern: /sk-ant-[A-Za-z0-9_-]{16,}/g,
  },
];

/** @param {string} text */
const scan = (text) =>
  SECRETS.flatMap(({ name, pattern, isPlaceholder }) =>
    [...text.matchAll(pattern)]
      .filter((match) => !isPlaceholder?.(match))
      .map((match) => ({ name, line: text.slice(0, match.index).split("\n").length })),
  );

/** @param {string} text */
const nameSecrets = (text) => scan(text).map(({ name }) => name);

test("no tracked file holds a real Worker address, account id, code, token, or key", () => {
  const found = readTextFiles().flatMap(({ path, text }) =>
    scan(text).map(({ name, line }) => `${path}:${line} ${name}`),
  );
  assert.deepEqual(found, []);
});

test("placeholders pass", () => {
  assert.deepEqual(
    nameSecrets("https://laundry-machine-availability.example.workers.dev/status"),
    [],
  );
  assert.deepEqual(nameSecrets("the example.workers.dev subdomain"), []);
  assert.deepEqual(nameSecrets(`CLOUDFLARE_ACCOUNT_ID=${"7".repeat(32)}`), []);
  assert.deepEqual(nameSecrets(`ACCESS_CODE="${"x".repeat(12)}"`), []);
  assert.deepEqual(nameSecrets(`AC${"0".repeat(32)}`), []);
});

test("real-looking values are found", () => {
  const subdomain = ["laundry", "someone", "workers", "dev"].join(".");
  assert.deepEqual(nameSecrets(`https://${subdomain}/status`), ["a real workers.dev subdomain"]);
  const hex = "0123456789abcdef".repeat(2);
  assert.deepEqual(nameSecrets(`account ${hex}`), [
    "a Cloudflare account id or a 32-character key",
  ]);
  assert.deepEqual(nameSecrets(`CLOUDFLARE_API_TOKEN=${"Ab3_".repeat(10)}`), [
    "a Cloudflare API token",
  ]);
  assert.deepEqual(nameSecrets(`ACCESS_CODE="${"correct-horse"}"`), ["an access code"]);
  assert.deepEqual(nameSecrets(`AC${hex}`), ["a Twilio account or key id"]);
  assert.deepEqual(nameSecrets(["ghp", "a".repeat(36)].join("_")), ["a GitHub token"]);
  assert.deepEqual(nameSecrets(["sk", "ant", "api03", "a".repeat(20)].join("-")), [
    "an Anthropic API key",
  ]);
});
