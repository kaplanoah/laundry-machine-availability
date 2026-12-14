import { writeKeywordReplies } from "./texting.js";
import { sendText } from "./twilio-send.js";

/**
 * Texts a number that just signed up to confirm it, in the words the campaign registered for
 * START, at most once per CONFIRMATION_GAP_MS; a failed send doesn't count toward it. The
 * confirmation names the brand, so a sent one counts as the introduction and the first status
 * reply leaves the name out. Says whether it sent.
 * @param {object} confirmation
 * @param {import("./env.js").Store} confirmation.store
 * @param {import("./twilio-send.js").TwilioSender | null} confirmation.sender Null when the
 *   Worker has no Twilio API key, and then nothing is sent.
 * @param {typeof fetch} confirmation.fetcher
 * @param {import("./pages.js").Site} confirmation.site
 * @param {string} confirmation.phoneNumber In E.164 form.
 * @param {number} confirmation.now
 */
export async function confirmSignUp({ store, sender, fetcher, site, phoneNumber, now }) {
  if (sender === null) return false;
  if (!(await store.claimConfirmation(phoneNumber, now))) return false;
  const sent = await sendText(fetcher, sender, phoneNumber, writeKeywordReplies(site).start);
  if (sent) await store.claimIntroduction(phoneNumber, now);
  else await store.releaseConfirmation(phoneNumber);
  return sent;
}
