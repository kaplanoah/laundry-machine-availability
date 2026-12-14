import { REQUIRED_PHRASES } from "./phrasing-prompt.js";
import { listPlaceholders } from "./templates.js";
import { BANNED_WORDS, PRONOUNS } from "./wording.js";

/** Room for a reworded answer, a little more than the longest fixed sentence. */
export const MAX_PHRASED_LENGTH = 240;

/** Clock times like "7:42 PM", which must come through exactly. */
const CLOCK_TIME = /\b\d{1,2}:\d{2} [AP]M\b/g;

/** Numbers in words would get past the digit check, so none may appear. */
const NUMBER_WORDS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|forty-five|fifty|sixty|half|quarter|hour|hours|noon|midnight)\b/i;

/** Cheerful openers and exclamations; answers stay plain and direct, as the owner asked. */
const CHEERY = /!|^\s*(good|great|nice|lucky|perfect|awesome|heads up|hooray|yay)\b/i;

/**
 * Words that flip a sentence's meaning, like "not available". The fixed unknown sentence says
 * "hasn't", so a rewording may use only the ones its status sentence already does.
 */
const NEGATIONS = /\b(not|no|nor|never|nothing|none|nobody|without|\w+n't|cannot)\b/gi;

/** Links, addresses and markup a text never carries. */
const LINK_OR_MARKUP = /https?:|www\.|[<>@*#_`[\]{}]/i;

/** Letters, digits and ordinary punctuation on one line, so a text stays one plain message. */
const PLAIN_ASCII_LINE = /^[\x20-\x7E]+$/;

/**
 * Words that say the opposite of each status.
 * @type {Record<import("./machine-status.js").MachineStatus["kind"], RegExp>} */
const CONTRADICTIONS = {
  available: /\b(in use|running|finished|unknown|busy)\b/i,
  running: /\b(unknown|is available|available now|available right now)\b/i,
  finished: /\b(unknown|in use|running)\b/i,
  unknown: /\b(is available|in use|is running|finished)\b/i,
};

/**
 * @param {string} text
 * @returns {string[]}
 */
function listNegations(text) {
  return (text.match(NEGATIONS) ?? []).map((word) => word.toLowerCase());
}

/**
 * @param {string} text
 * @returns {string[]}
 */
function listNumbers(text) {
  return text.match(/\d+/g) ?? [];
}

/**
 * The words that must sit in the same clause as each of a running cycle's times, so a time can't
 * land where another belongs, like the start time where the end goes. A clause holding one time
 * may use only that time's words.
 * @type {Record<string, RegExp>}
 */
const PLACEHOLDER_CUES = {
  start: /\b(start|started|starting|since|began|begun)\b/i,
  normal_end: /\b(normal|normally|usual|usually|typical|regular)\b/i,
  long_end: /\b(long|longer|longest|latest)\b/i,
};

/** Where a sentence breaks into clauses: punctuation, or "and" joining two of them. */
const CLAUSE_BREAK = /[.,;:]|\band\b/i;

/**
 * Whether each of a running cycle's times sits in a clause that says what it is, with no other
 * time or another time's words.
 * @param {string} phrasedTemplate
 */
function arePlaceholdersInPlace(phrasedTemplate) {
  for (const clause of phrasedTemplate.split(CLAUSE_BREAK)) {
    const names = listPlaceholders(clause).filter((name) => name in PLACEHOLDER_CUES);
    if (names.length > 1) return false;
    if (names.length === 0) continue;
    const words = clause.replace(/\{[a-z_]+\}/g, "");
    for (const [name, cue] of Object.entries(PLACEHOLDER_CUES)) {
      if (cue.test(words) !== (name === names[0])) return false;
    }
  }
  return true;
}

/**
 * Whether Claude's template uses each of the fixed template's placeholders exactly once, each in
 * a clause that says what it is, and writes no number of its own, so every fact comes from the
 * Worker and lands where it belongs.
 * @param {string} phrasedTemplate
 * @param {string} statusTemplate
 */
export function isTemplateSafe(phrasedTemplate, statusTemplate) {
  if (/\d/.test(phrasedTemplate)) return false;
  const given = listPlaceholders(statusTemplate).sort();
  const used = listPlaceholders(phrasedTemplate).sort();
  if (given.length !== used.length || given.some((name, index) => name !== used[index])) {
    return false;
  }
  return arePlaceholdersInPlace(phrasedTemplate);
}

/**
 * Whether Claude's wording may be sent in place of the fixed status sentence: it keeps every fact,
 * adds none, keeps the status's meaning, and follows the wording rules.
 * @param {string} phrased
 * @param {string} statusSentence The fixed sentence the facts came from.
 * @param {import("./machine-status.js").MachineStatus["kind"]} kind
 */
export function isPhrasingSafe(phrased, statusSentence, kind) {
  if (phrased.length === 0 || phrased.length > MAX_PHRASED_LENGTH) return false;
  if (!PLAIN_ASCII_LINE.test(phrased) || LINK_OR_MARKUP.test(phrased)) return false;
  if (CHEERY.test(phrased)) return false;
  if (PRONOUNS.test(phrased) || BANNED_WORDS.test(phrased) || NUMBER_WORDS.test(phrased)) {
    return false;
  }
  if (!/\bwashing machine\b/i.test(phrased)) return false;
  // On word boundaries, so "unavailable" or "unfinished" doesn't count as the phrase.
  if (!new RegExp(`\\b${REQUIRED_PHRASES[kind]}\\b`, "i").test(phrased)) return false;
  if (CONTRADICTIONS[kind].test(phrased)) return false;
  const givenNegations = listNegations(statusSentence);
  if (!listNegations(phrased).every((word) => givenNegations.includes(word))) return false;
  const times = statusSentence.match(CLOCK_TIME) ?? [];
  if (!times.every((time) => phrased.includes(time))) return false;
  if (statusSentence.includes("UTC") && !phrased.includes("UTC")) return false;
  const givenNumbers = listNumbers(statusSentence);
  const phrasedNumbers = listNumbers(phrased);
  return (
    phrasedNumbers.every((number) => givenNumbers.includes(number)) &&
    givenNumbers.every((number) => phrasedNumbers.includes(number))
  );
}
