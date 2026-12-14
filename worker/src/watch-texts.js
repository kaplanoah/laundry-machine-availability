import { readTextingStatus } from "./consents.js";
import { readMachineStatus } from "./readings.js";
import { writeWatchText } from "./status-text.js";
import { listWatchedSensors, takeDueWatches } from "./watches.js";

/**
 * Ends every watch that is due and says what to send. A number that has since texted STOP gets
 * nothing, though STOP already ends its watch.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {import("./twilio-send.js").OutgoingText[]}
 */
export function collectWatchTexts(sql, now, settings) {
  return listWatchedSensors(sql)
    .flatMap((sensor) =>
      takeDueWatches(sql, sensor, readMachineStatus(sql, sensor, now, settings), now),
    )
    .filter(({ phoneNumber }) => readTextingStatus(sql, phoneNumber) === "signed-up")
    .map(({ phoneNumber, reason }) => ({ phoneNumber, body: writeWatchText(reason) }));
}
