/**
 * What the Worker needs to send a text through Twilio: the account, an API key that can send
 * messages, and the Messaging Service whose registered campaign the text goes out under.
 * @typedef {object} TwilioSender
 * @property {string} accountSid Starts with AC.
 * @property {string} apiKeySid Starts with SK.
 * @property {string} apiKeySecret
 * @property {string} messagingServiceSid Starts with MG.
 */

/**
 * A text the Worker sends first, rather than in reply.
 * @typedef {object} OutgoingText
 * @property {string} phoneNumber In E.164 form.
 * @property {string} body
 */

/** Twilio's ids are two letters and 32 hex digits. Checked so an id can't change the address. */
const SID_PATTERN = /^[A-Z]{2}[0-9a-f]{32}$/;

/** Long enough for Twilio to answer, short enough that sign-up never hangs on it. */
const SEND_TIMEOUT_MS = 5000;

/**
 * @param {string | undefined} sid
 * @param {string} prefix
 */
function isSid(sid, prefix) {
  return typeof sid === "string" && sid.startsWith(prefix) && SID_PATTERN.test(sid);
}

/**
 * The sender the Worker's secrets set up, or null when any is missing or malformed, so the Worker
 * sends nothing rather than half-configured texts.
 * @param {import("./env.js").Env} env
 * @returns {TwilioSender | null}
 */
export function readTwilioSender(env) {
  const { TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET } = env;
  const { TWILIO_MESSAGING_SERVICE_SID } = env;
  if (
    !isSid(TWILIO_ACCOUNT_SID, "AC") ||
    !isSid(TWILIO_API_KEY_SID, "SK") ||
    !isSid(TWILIO_MESSAGING_SERVICE_SID, "MG") ||
    !TWILIO_API_KEY_SECRET
  ) {
    return null;
  }
  return {
    accountSid: /** @type {string} */ (TWILIO_ACCOUNT_SID),
    apiKeySid: /** @type {string} */ (TWILIO_API_KEY_SID),
    apiKeySecret: TWILIO_API_KEY_SECRET,
    messagingServiceSid: /** @type {string} */ (TWILIO_MESSAGING_SERVICE_SID),
  };
}

/**
 * The request that asks Twilio's Messages API to send one text.
 * https://www.twilio.com/docs/messaging/api/message-resource#create-a-message-resource
 * @param {TwilioSender} sender
 * @param {string} to In E.164 form, like +12125550123.
 * @param {string} body
 */
export function buildTextRequest(sender, to, body) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${sender.accountSid}/Messages.json`;
  const credentials = btoa(`${sender.apiKeySid}:${sender.apiKeySecret}`);
  return {
    url,
    init: {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: to,
        MessagingServiceSid: sender.messagingServiceSid,
        Body: body,
      }).toString(),
    },
  };
}

/**
 * Sends one text and says whether Twilio took it. Never throws: a text that can't be sent must
 * not break what the person was doing. Logs only the status, never the number or the text.
 * @param {typeof fetch} fetcher
 * @param {TwilioSender} sender
 * @param {string} to
 * @param {string} body
 */
export async function sendText(fetcher, sender, to, body) {
  const { url, init } = buildTextRequest(sender, to, body);
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
    if (!response.ok) console.warn(`Twilio didn't send the text: HTTP ${response.status}.`);
    return response.ok;
  } catch (error) {
    console.warn(`Couldn't reach Twilio to send the text: ${String(error)}`);
    return false;
  }
}

/**
 * Sends each text in turn. A failed one is logged by sendText and doesn't stop the rest.
 * @param {typeof fetch} fetcher
 * @param {TwilioSender} sender
 * @param {OutgoingText[]} texts
 */
export async function sendTexts(fetcher, sender, texts) {
  for (const { phoneNumber, body } of texts) await sendText(fetcher, sender, phoneNumber, body);
}
