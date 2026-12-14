import { isPhrasingSafe, isTemplateSafe } from "./phrasing-check.js";
import { listStatusFacts, writeStatusSentence, writeStatusTemplate } from "./status-text.js";
import { fillTemplate } from "./templates.js";

/**
 * The washing machine's status in words that fit the question: Claude's, when a phraser is set up
 * and its words pass every check, otherwise the fixed sentence. Claude rewords a template, and the
 * Worker fills in the facts, so every time comes from the status.
 * @param {import("./machine-status.js").MachineStatus} status
 * @param {string | null} question
 * @param {{ now: number, timeZone: string, phrase: import("./claude-phrasing.js").Phraser | null }} voice
 */
export async function phraseStatus(status, question, { now, timeZone, phrase }) {
  const statusSentence = writeStatusSentence(status, now, timeZone);
  if (phrase === null) return statusSentence;
  const statusTemplate = writeStatusTemplate(status, now);
  try {
    const phrasedTemplate = await phrase(statusTemplate, status.kind, question);
    const phrased =
      phrasedTemplate !== null && isTemplateSafe(phrasedTemplate, statusTemplate)
        ? fillTemplate(phrasedTemplate, listStatusFacts(status, now, timeZone))
        : null;
    if (phrased !== null && isPhrasingSafe(phrased, statusSentence, status.kind)) return phrased;
    console.warn("Claude's wording failed a check, so the fixed wording was sent.");
  } catch (error) {
    // Only the error's kind: its message could quote the request, which holds a text's words.
    console.warn(
      `Claude couldn't word the answer (${describeError(error)}), so the fixed wording was sent.`,
    );
  }
  return statusSentence;
}

/** @param {unknown} error */
function describeError(error) {
  if (error instanceof Error) {
    const status = /** @type {{ status?: unknown }} */ (error).status;
    return typeof status === "number" ? `${error.name}, HTTP ${status}` : error.name;
  }
  return "unknown error";
}
