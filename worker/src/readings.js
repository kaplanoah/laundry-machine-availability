import { advanceDetection, createDetectionState } from "./detection.js";

/** How long raw readings are kept, long enough to tune detection on a season of real cycles. */
export const READINGS_KEPT_MS = 90 * 24 * 60 * 60 * 1000;

/** @param {import("./attempts.js").SqlStorage} sql */
export function createReadingsTables(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS readings (sensor TEXT NOT NULL, received_at INTEGER NOT NULL, vibration REAL NOT NULL, loudness REAL NOT NULL, light REAL NOT NULL, battery REAL NOT NULL)",
  );
  sql.exec("CREATE INDEX IF NOT EXISTS readings_by_time ON readings (received_at)");
  sql.exec(
    "CREATE TABLE IF NOT EXISTS detection_states (sensor TEXT PRIMARY KEY, state TEXT NOT NULL)",
  );
  sql.exec(
    "CREATE TABLE IF NOT EXISTS cycles (sensor TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL)",
  );
}

/**
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} sensor
 * @returns {import("./detection.js").DetectionState}
 */
export function readDetectionState(sql, sensor) {
  const [row] = sql.exec("SELECT state FROM detection_states WHERE sensor = ?", sensor).toArray();
  return row === undefined ? createDetectionState() : JSON.parse(String(row.state));
}

/**
 * Keeps a reading, moves the sensor's detection forward by it, and logs any cycle it ended. The
 * reading is stamped when it arrives: the sensor has no clock, and LoRa takes well under a second.
 * Readings past their keeping time are dropped on the way.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {import("./sensor-reading.js").SensorReading} reading
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
export function recordReading(sql, reading, now, settings) {
  const { sensor, vibration, loudness, light, battery } = reading;
  sql.exec(
    "INSERT INTO readings (sensor, received_at, vibration, loudness, light, battery) VALUES (?, ?, ?, ?, ?, ?)",
    sensor,
    now,
    vibration,
    loudness,
    light,
    battery,
  );
  sql.exec("DELETE FROM readings WHERE received_at < ?", now - READINGS_KEPT_MS);
  const step = advanceDetection(
    readDetectionState(sql, sensor),
    { at: now, vibration, loudness },
    settings,
  );
  sql.exec(
    "INSERT OR REPLACE INTO detection_states (sensor, state) VALUES (?, ?)",
    sensor,
    JSON.stringify(step.state),
  );
  if (step.endedCycle !== null) {
    sql.exec(
      "INSERT INTO cycles (sensor, started_at, ended_at) VALUES (?, ?, ?)",
      sensor,
      step.endedCycle.startedAt,
      step.endedCycle.endedAt,
    );
  }
}
