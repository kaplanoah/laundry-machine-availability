import { isAccessCodeCorrect } from "./access.js";
import { escapeHtml } from "./html.js";

/**
 * Twilio's signature over a webhook request: HMAC-SHA1, keyed with the account's auth token, of the
 * full URL followed by each form field's name and value, sorted by name.
 * https://www.twilio.com/docs/usage/webhooks/webhooks-security
 * @param {string} url
 * @param {[string, string][]} fields
 * @param {string} authToken
 */
async function signTwilioRequest(url, fields, authToken) {
  const sorted = fields.toSorted(([first], [second]) =>
    first < second ? -1 : first > second ? 1 : 0,
  );
  const data = url + sorted.map(([name, value]) => name + value).join("");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
  return btoa(String.fromCharCode(...signature));
}

/**
 * Whether a webhook request really came from Twilio, so nobody else can make the Worker look up a
 * number or record an opt-out.
 * @param {string} url
 * @param {[string, string][]} fields
 * @param {string | null} signature The X-Twilio-Signature header.
 * @param {string} authToken
 */
export async function isTwilioSignatureValid(url, fields, signature, authToken) {
  if (!signature) return false;
  return isAccessCodeCorrect(signature, await signTwilioRequest(url, fields, authToken));
}

/**
 * The TwiML answer to an incoming text: one reply, or none.
 * @param {string | null} reply
 */
export function writeTwiml(reply) {
  const message = reply === null ? "" : `<Message>${escapeHtml(reply)}</Message>`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${message}</Response>`;
}
