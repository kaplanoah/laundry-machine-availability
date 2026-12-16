import { readTextingStatus } from "./consents.js";
import { nameMachine } from "./machines.js";
import { formatPastTime } from "./status-text.js";

/**
 * A LiPo below this has roughly a tenth of its charge left: a day or two at the sensor's draw.
 * Tune once battery mode measures the real drain.
 */
export const LOW_BATTERY_VOLTS = 3.5;

/** A battery back above this has been charged, so the next low one is worth another alert. */
export const CHARGED_VOLTS = 3.8;

/**
 * What the owner hears about a sensor's health.
 * @typedef {"offline" | "low-battery"} AlertKind
 */

/**
 * The newest that's known about a sensor.
 * @typedef {object} SensorHealth
 * @property {string} sensor
 * @property {number} lastReadingAt
 * @property {number} battery Volts, in the newest reading.
 */

/**
 * What to change about a sensor's open alerts, and what to tell the owner.
 * @typedef {object} HealthChange
 * @property {AlertKind[]} open Alerts that start now, each texted.
 * @property {AlertKind[]} close Alerts that are over. Only a sensor coming back is texted.
 */

/**
 * What /health says about a sensor, for an outside monitor. It names no time and no reading, so
 * it says nothing of when the washing machine runs: an idle sensor still reports every 15 minutes.
 * @typedef {object} SensorSummary
 * @property {string} sensor
 * @property {boolean} reporting Whether it has reported recently enough to know the status.
 * @property {boolean} batteryLow
 * @property {boolean} batteryCharged High enough that a low battery has been charged since.
 */

/** @param {import("./attempts.js").SqlStorage} sql */
export function createAlertsTable(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS sensor_alerts (sensor TEXT NOT NULL, kind TEXT NOT NULL, opened_at INTEGER NOT NULL, PRIMARY KEY (sensor, kind))",
  );
}

/**
 * Whether a sensor has been quiet long enough that the washer's status is unknown.
 * @param {number} lastReadingAt
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
function isOffline(lastReadingAt, now, settings) {
  return now - lastReadingAt >= settings.offlineAfterMs;
}

/**
 * Which alerts start and end for a sensor now. Each alert is texted once when it starts, so a
 * quiet sensor or a low battery isn't repeated every check.
 * @param {SensorHealth} health
 * @param {Set<AlertKind>} openAlerts
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {HealthChange}
 */
export function decideHealthChange(health, openAlerts, now, settings) {
  /** @type {HealthChange} */
  const change = { open: [], close: [] };
  const { reporting, batteryLow, batteryCharged } = summarizeSensorHealth(health, now, settings);
  if (!reporting && !openAlerts.has("offline")) change.open.push("offline");
  if (reporting && openAlerts.has("offline")) change.close.push("offline");
  if (batteryLow && !openAlerts.has("low-battery")) change.open.push("low-battery");
  if (batteryCharged && openAlerts.has("low-battery")) change.close.push("low-battery");
  return change;
}

/**
 * A sensor's health, as /health tells it.
 * @param {SensorHealth} health
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @returns {SensorSummary}
 */
export function summarizeSensorHealth(health, now, settings) {
  return {
    sensor: health.sensor,
    reporting: !isOffline(health.lastReadingAt, now, settings),
    batteryLow: health.battery < LOW_BATTERY_VOLTS,
    batteryCharged: health.battery >= CHARGED_VOLTS,
  };
}

/**
 * The owner's text about an alert starting, or a sensor coming back.
 * @param {"offline" | "low-battery" | "back"} event
 * @param {SensorHealth} health
 * @param {number} now
 * @param {string} timeZone
 */
export function writeHealthText(event, health, now, timeZone) {
  const name = `The ${nameMachine(health.sensor)} sensor`;
  if (event === "offline") {
    const since = formatPastTime(health.lastReadingAt, now, timeZone);
    return `Sensor alert: ${name} hasn't reported since ${since}. Check that the bridge upstairs has power and Wi-Fi, then the sensor's battery.`;
  }
  if (event === "low-battery") {
    return `Sensor alert: ${name}'s battery is low (${health.battery.toFixed(2)} V). Charge the battery within a day or two.`;
  }
  return `${name} is reporting again.`;
}

/**
 * The newest reading's time and battery for every sensor that has reported.
 * @param {import("./attempts.js").SqlStorage} sql
 * @returns {SensorHealth[]}
 */
export function readSensorHealth(sql) {
  return sql
    .exec(
      "SELECT sensor, received_at, battery FROM readings AS newest WHERE received_at = (SELECT MAX(received_at) FROM readings WHERE sensor = newest.sensor) ORDER BY sensor",
    )
    .toArray()
    .map((row) => ({
      sensor: String(row.sensor),
      lastReadingAt: Number(row.received_at),
      battery: Number(row.battery),
    }));
}

/**
 * Each sensor's health, as /health tells it.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
export function readSensorSummaries(sql, now, settings) {
  return readSensorHealth(sql).map((health) => summarizeSensorHealth(health, now, settings));
}

/**
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} sensor
 * @returns {Set<AlertKind>}
 */
function readOpenAlerts(sql, sensor) {
  const rows = sql.exec("SELECT kind FROM sensor_alerts WHERE sensor = ?", sensor).toArray();
  return new Set(rows.map((row) => /** @type {AlertKind} */ (String(row.kind))));
}

/**
 * Opens and closes each sensor's alerts as its health says, and returns the texts the owner
 * should get. The owner gets them only while signed up for texts, like everyone else.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} ownerPhoneNumber In E.164 form.
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 * @param {string} timeZone
 * @returns {import("./twilio-send.js").OutgoingText[]}
 */
export function collectHealthTexts(sql, ownerPhoneNumber, now, settings, timeZone) {
  // Leave alerts untouched until the owner can hear them, so signing up later still brings
  // news of a problem that's still going on.
  if (readTextingStatus(sql, ownerPhoneNumber) !== "signed-up") return [];
  /** @type {string[]} */
  const bodies = [];
  for (const health of readSensorHealth(sql)) {
    const change = decideHealthChange(health, readOpenAlerts(sql, health.sensor), now, settings);
    for (const kind of change.open) {
      sql.exec(
        "INSERT INTO sensor_alerts (sensor, kind, opened_at) VALUES (?, ?, ?)",
        health.sensor,
        kind,
        now,
      );
      bodies.push(writeHealthText(kind, health, now, timeZone));
    }
    for (const kind of change.close) {
      sql.exec("DELETE FROM sensor_alerts WHERE sensor = ? AND kind = ?", health.sensor, kind);
      if (kind === "offline") bodies.push(writeHealthText("back", health, now, timeZone));
    }
  }
  return bodies.map((body) => ({ phoneNumber: ownerPhoneNumber, body }));
}

/**
 * When the next sensor would go quiet long enough to count as offline, or null if none can.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
export function findNextHealthCheck(sql, now, settings) {
  const times = readSensorHealth(sql)
    .filter((health) => !isOffline(health.lastReadingAt, now, settings))
    .map((health) => health.lastReadingAt + settings.offlineAfterMs);
  return times.length > 0 ? Math.min(...times) : null;
}

/**
 * Whether a new reading could start or end an alert, so the store should check right away
 * rather than wait for its next scheduled look.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {import("./sensor-reading.js").SensorReading} reading
 */
export function needsHealthCheck(sql, reading) {
  return reading.battery < LOW_BATTERY_VOLTS || readOpenAlerts(sql, reading.sensor).size > 0;
}
