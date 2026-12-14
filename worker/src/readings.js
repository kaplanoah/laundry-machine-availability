import { estimateCycleLengths } from "./cycle-length.js";
import { advanceDetection, createDetectionState } from "./detection.js";
import { describeMachine } from "./machine-status.js";

/** Enough recent cycles to estimate from, even after dropping ones too short to be real. */
const CYCLES_TO_READ = 100;

/** How long raw readings are kept, long enough to tune detection on a season of real cycles. */
export const READINGS_KEPT_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Columns added to readings after it was first made, with their types. Rows kept from before have
 * them empty.
 */
const ADDED_READING_COLUMNS = [
  ["band_means", "TEXT"],
  ["band_peaks", "TEXT"],
  ["band_spreads", "TEXT"],
  ["tone", "REAL"],
  ["stage", "TEXT"],
];

/** @param {import("./attempts.js").SqlStorage} sql */
export function createReadingsTables(sql) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS readings (sensor TEXT NOT NULL, received_at INTEGER NOT NULL, vibration REAL NOT NULL, loudness REAL NOT NULL, light REAL NOT NULL, battery REAL NOT NULL)",
  );
  const columns = new Set(
    sql
      .exec("PRAGMA table_info(readings)")
      .toArray()
      .map((column) => column.name),
  );
  for (const [name, type] of ADDED_READING_COLUMNS) {
    if (!columns.has(name)) sql.exec(`ALTER TABLE readings ADD COLUMN ${name} ${type}`);
  }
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

/** @param {import("./attempts.js").SqlStorage} sql */
export function findNextReadingExpiry(sql) {
  const [row] = sql.exec("SELECT MIN(received_at) AS oldest FROM readings").toArray();
  return typeof row?.oldest === "number" ? row.oldest + READINGS_KEPT_MS + 1 : null;
}

/**
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {number} now
 */
export function purgeOldReadings(sql, now) {
  sql.exec("DELETE FROM readings WHERE received_at < ?", now - READINGS_KEPT_MS);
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
  // The band lists are kept as JSON text; SQLite's json_extract reads them back for tuning.
  sql.exec(
    "INSERT INTO readings (sensor, received_at, vibration, loudness, light, battery, band_means, band_peaks, band_spreads, tone, stage) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    sensor,
    now,
    vibration,
    loudness,
    light,
    battery,
    JSON.stringify(reading.bandMeans),
    JSON.stringify(reading.bandPeaks),
    JSON.stringify(reading.bandSpreads),
    reading.tone,
    reading.stage,
  );
  purgeOldReadings(sql, now);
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

/**
 * A sensor's most recent cycles, oldest first.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} sensor
 * @returns {import("./detection.js").Cycle[]}
 */
export function readRecentCycles(sql, sensor) {
  const rows = sql
    .exec(
      "SELECT started_at, ended_at FROM cycles WHERE sensor = ? ORDER BY ended_at DESC LIMIT ?",
      sensor,
      CYCLES_TO_READ,
    )
    .toArray();
  return rows.reverse().map((row) => ({
    startedAt: Number(row.started_at),
    endedAt: Number(row.ended_at),
  }));
}

/**
 * What can be said about a sensor's machine now, from its detection state and past cycles.
 * @param {import("./attempts.js").SqlStorage} sql
 * @param {string} sensor
 * @param {number} now
 * @param {import("./detection-settings.js").DetectionSettings} settings
 */
export function readMachineStatus(sql, sensor, now, settings) {
  const cycleLengths = estimateCycleLengths(readRecentCycles(sql, sensor), settings);
  return describeMachine(readDetectionState(sql, sensor), now, settings, cycleLengths);
}
