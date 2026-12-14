/**
 * Twilio's own keywords. Twilio replies to these itself (with the texts set under Advanced Opt-Out
 * on the Messaging Service) and blocks every later message to a number that sent STOP. The Worker
 * only records what they mean, so it never sends a second reply. YES is missing on purpose: it
 * answers the in-use reply's question, so the owner removes it from Twilio's opt-in keywords (see
 * Texting in the README). The campaign registered only START.
 * https://help.twilio.com/articles/223134027
 * @type {Record<string, "stop" | "start" | "help">}
 */
const KEYWORDS = {
  STOP: "stop",
  STOPALL: "stop",
  UNSUBSCRIBE: "stop",
  CANCEL: "stop",
  END: "stop",
  QUIT: "stop",
  REVOKE: "stop",
  OPTOUT: "stop",
  START: "start",
  UNSTOP: "start",
  HELP: "help",
  INFO: "help",
};

/**
 * Which keyword a text is, if any. Twilio says so in OptOutType when Advanced Opt-Out is on;
 * otherwise the text must be the keyword alone, the way Twilio matches it.
 * @param {string} body
 * @param {string | null} optOutType
 * @returns {"stop" | "start" | "help" | null}
 */
export function findKeyword(body, optOutType) {
  return KEYWORDS[(optOutType ?? body).trim().toUpperCase()] ?? null;
}

/**
 * How a text names who sent it, as in "Alex Sample's Washing Machine Availability: ...". Every
 * message that names the sender uses this, so they all read the same.
 * @param {string} brandName
 */
export function writeSender(brandName) {
  return `${brandName}'s Washing Machine Availability`;
}

/**
 * Twilio's replies to the keywords, in the words the texting campaign registered. Twilio sends
 * them, so each copy's owner pastes these into Advanced Opt-Out (`npm run twilio-replies`).
 * Messages never carry links, as the campaign registered.
 * @param {import("./pages.js").Site} site
 */
export function writeKeywordReplies({ brandName, contactEmail }) {
  const sender = writeSender(brandName);
  return {
    stop: `${sender}: You're unsubscribed and won't get any more replies.`,
    start: `${sender}: You're signed up for washer status replies. Messages are sent only when you text us, up to a few a day. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`,
    help: `${sender}: Text any question to get the washer's status. Msg & data rates may apply. Reply STOP to opt out. Help: ${contactEmail}`,
  };
}
