import { readTextingStatus } from "./consents.js";
import { readMachineStatus } from "./readings.js";
import { writeWatchText } from "./status-text.js";
import { sendText } from "./twilio-send.js";
import { listWatchedSensors, takeDueWatches } from "./watches.js";

/**
 * A text the store owes someone who asked to be told when the washer is done.
 * @typedef {object} OutgoingText
 * @property {string} phoneNumber
 * @property {string} body
 */

/**
 * Ends every watch that is due and says what to send. A number that has since texted STOP gets
 * nothing, though STOP already ends its watch.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {OutgoingText[]}
 */
export function collectWatchTexts(sql, now, settings) {
  return listWatchedSensors(sql)
    .flatMap((sensor) =>
      takeDueWatches(sql, sensor, readMachineStatus(sql, sensor, now, settings), now),
    )
    .filter(({ phoneNumber }) => readTextingStatus(sql, phoneNumber) === "signed-up")
    .map(({ phoneNumber, reason }) => ({ phoneNumber, body: writeWatchText(reason) }));
}

/**
 * Sends each text in turn. A failed one is logged by sendText and doesn't stop the rest.
 * @param {typeof fetch} fetcher
 * @param {import("./twilio-send.js").TwilioSender} sender
 * @param {OutgoingText[]} texts
 */
export async function sendWatchTexts(fetcher, sender, texts) {
  for (const { phoneNumber, body } of texts) await sendText(fetcher, sender, phoneNumber, body);
}
