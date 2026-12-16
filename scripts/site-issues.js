// Decides which issues the site watch keeps open: one while the site isn't answering, and one for
// each sensor that isn't reporting or whose battery is low. Each closes once it's right again.
import { CHARGED_VOLTS, LOW_BATTERY_VOLTS } from "../worker/src/health.js";
import { DETECTION_SETTINGS } from "../worker/src/detection-settings.js";
import { nameMachine } from "../worker/src/machines.js";

/**
 * A problem the watch looked at. `failing` is null when this check can't tell, so its issue stays
 * as it is.
 * @typedef {object} Finding
 * @property {string} title The issue's title, which is how a later run finds it again.
 * @property {boolean | null} failing
 * @property {string} body What's wrong and how to fix it, for a new issue.
 * @property {string} recovery What's right again, for the comment that closes the issue.
 */

/**
 * What to do about one finding.
 * @typedef {{ action: "open", title: string, body: string }
 *   | { action: "close", number: number, comment: string, title: string }
 *   | { action: "keep", number: number, title: string }} IssueStep
 */

export const SITE_ISSUE_TITLE = "The website isn't answering";

/** @param {string} sensor */
export const nameQuietIssue = (sensor) => `The ${nameMachine(sensor)} sensor isn't reporting`;

/** @param {string} sensor */
export const nameBatteryIssue = (sensor) => `The ${nameMachine(sensor)} sensor's battery is low`;

/**
 * @param {string | null} reason Why the site isn't answering, or null when it is.
 * @param {string} runUrl
 * @returns {Finding}
 */
function findSiteProblem(reason, runUrl) {
  return {
    title: SITE_ISSUE_TITLE,
    failing: reason !== null,
    body: `Checked twice a minute apart, ${reason}.\n\nLook at the Worker's logs in the Cloudflare dashboard and at the latest Deploy run. See [the check's run](${runUrl}). This issue closes itself once the website answers again.`,
    recovery: "The website answers again",
  };
}

/**
 * @param {import("../worker/src/health.js").SensorSummary} sensor
 * @param {string} runUrl
 * @returns {Finding[]}
 */
function findSensorProblems(sensor, runUrl) {
  const quietMinutes = DETECTION_SETTINGS.offlineAfterMs / 60_000;
  return [
    {
      title: nameQuietIssue(sensor.sensor),
      failing: !sensor.reporting,
      body: `The sensor hasn't reported for ${quietMinutes} minutes or more, so the washing machine's status is unknown. Check that the bridge upstairs has power and Wi-Fi, then the sensor's battery.\n\nSee [the check's run](${runUrl}). This issue closes itself once the sensor reports again.`,
      recovery: "The sensor reports again",
    },
    {
      title: nameBatteryIssue(sensor.sensor),
      // Between low and charged, a battery hasn't been charged yet, so its issue stays as it is.
      failing: sensor.batteryLow ? true : sensor.batteryCharged ? false : null,
      body: `The sensor's battery is below ${LOW_BATTERY_VOLTS} V, which lasts a day or two. Charge it.\n\nSee [the check's run](${runUrl}). This issue closes itself once the battery is back above ${CHARGED_VOLTS} V.`,
      recovery: "The battery is charged",
    },
  ];
}

/**
 * Everything this check could tell. While the site is down, the sensors are unknown, so their
 * issues are left alone.
 * @param {import("./check-site.js").SiteCheck} check
 * @param {string} runUrl
 * @returns {Finding[]}
 */
export function listFindings(check, runUrl) {
  if (check.status === "down") return [findSiteProblem(check.reason, runUrl)];
  return [
    findSiteProblem(null, runUrl),
    ...check.sensors.flatMap((sensor) => findSensorProblems(sensor, runUrl)),
  ];
}

/**
 * Which issues to open, keep and close, given the open ones. An issue that a finding doesn't name
 * is left alone.
 * @param {Finding[]} findings
 * @param {{ number: number, title: string, pull_request?: unknown }[]} openIssues
 * @param {string} runUrl
 * @returns {IssueStep[]}
 */
export function planIssues(findings, openIssues, runUrl) {
  /** @type {IssueStep[]} */
  const steps = [];
  for (const { title, failing, body, recovery } of findings) {
    const issue = openIssues.find((open) => open.title === title && !open.pull_request);
    if (failing === true && issue) steps.push({ action: "keep", number: issue.number, title });
    if (failing === true && !issue) steps.push({ action: "open", title, body });
    if (failing === false && issue) {
      const comment = `${recovery}, as of [this run](${runUrl}).`;
      steps.push({ action: "close", number: issue.number, comment, title });
    }
  }
  return steps;
}
