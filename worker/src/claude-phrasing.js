import Anthropic from "@anthropic-ai/sdk";
import { writePhrasingPrompt } from "./phrasing-prompt.js";

/** The latest Claude model. */
const MODEL = "claude-opus-5-5";

/**
 * Twilio waits 15 seconds for the webhook's answer and Siri a little longer, so Claude gets a few
 * seconds and no retries before the fixed wording goes out instead.
 */
const PHRASING_TIMEOUT_MS = 6000;

/**
 * Asks Claude to reword a status template, and gives back its template, or null when it gave
 * none. Its words are only a candidate: `isTemplateSafe` and `isPhrasingSafe` decide whether
 * they're sent.
 * @callback Phraser
 * @param {string} statusTemplate
 * @param {import("./machine-status.js").MachineStatus["kind"]} kind
 * @param {string | null} question The text's words, or null when none were given, as from Siri.
 * @returns {Promise<string | null>}
 */

/**
 * The text of a finished answer, or null for one cut short or declined.
 * @param {import("@anthropic-ai/sdk").Anthropic.Message} message
 */
function readAnswerText(message) {
  if (message.stop_reason !== "end_turn") return null;
  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
  return text === "" ? null : text;
}

/**
 * A phraser that asks Claude, or null when the Worker has no ANTHROPIC_API_KEY, so answers keep
 * the fixed wording.
 * @param {import("./env.js").Env} env
 * @param {typeof fetch} fetcher Reaches the Claude API; tests pass a fake.
 * @returns {Phraser | null}
 */
export function readPhraser(env, fetcher) {
  if (!env.ANTHROPIC_API_KEY) return null;
  // Every setting is given here, so nothing in the runtime's environment can change where the
  // request goes, which credential it carries, or whether a text's words reach a log.
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    authToken: null,
    baseURL: "https://api.anthropic.com",
    logLevel: "off",
    fetch: fetcher,
    timeout: PHRASING_TIMEOUT_MS,
    maxRetries: 0,
  });
  return async (statusTemplate, kind, question) => {
    const { system, message } = writePhrasingPrompt(statusTemplate, kind, question);
    const answer = await client.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system,
      messages: [{ role: "user", content: message }],
    });
    return readAnswerText(answer);
  };
}
