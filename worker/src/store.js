import { DurableObject } from "cloudflare:workers";
import {
  FAILURE_WINDOW_MS,
  beginAttempt,
  createAttemptsTable,
  forgetAttempt,
  purgeOldAttempts,
} from "./attempts.js";
import {
  createConsentsTable,
  forgetPhoneNumber,
  readTextingStatus,
  claimConfirmation,
  claimIntroduction,
  releaseConfirmation,
  recordConsent,
  recordOptIn,
  recordOptOut,
} from "./consents.js";
import { DETECTION_SETTINGS } from "./detection-settings.js";
import { createReadingsTables, readMachineStatus, recordReading } from "./readings.js";
import { readTwilioSender } from "./twilio-send.js";
import { collectWatchTexts, sendWatchTexts } from "./watch-texts.js";
import { WATCH_CHECK_MS, createWatchesTable, listWatchedSensors, recordWatch } from "./watches.js";

/**
 * The Worker's one store, a SQLite Durable Object. It keeps recent wrong access codes, SMS consents and
 * opt-outs, open watches, and the machines' readings, detection state and cycles.
 * @extends {DurableObject<import("./env.js").Env>}
 */
export class LaundryStore extends DurableObject {
  /**
   * @param {import("cloudflare:workers").DurableObjectState} ctx
   * @param {import("./env.js").Env} env
   */
  constructor(ctx, env) {
    super(ctx, env);
    createAttemptsTable(ctx.storage.sql);
    createConsentsTable(ctx.storage.sql);
    createReadingsTables(ctx.storage.sql);
    createWatchesTable(ctx.storage.sql);
  }

  /**
   * Makes sure the alarm rings by `at`, keeping an earlier one.
   * @param {number} at
   */
  async scheduleAlarmBy(at) {
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > at) await this.ctx.storage.setAlarm(at);
  }

  /**
   * @param {import("./attempts.js").CodeName} codeName
   * @param {string} address
   * @param {number} now
   */
  async beginAttempt(codeName, address, now) {
    const attemptId = await beginAttempt(this.ctx.storage.sql, codeName, address, now);
    // Forget each attempt once its window ends, even if no one sends another code.
    if (attemptId !== null) await this.scheduleAlarmBy(now + FAILURE_WINDOW_MS);
    return attemptId;
  }

  /** @param {number} attemptId */
  forgetAttempt(attemptId) {
    forgetAttempt(this.ctx.storage.sql, attemptId);
  }

  // Wakes to forget old attempts and to text watchers, and rings again while either remains.
  async alarm() {
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    const nextExpiry = purgeOldAttempts(sql, now);
    const texts = collectWatchTexts(sql, now, DETECTION_SETTINGS);
    const sender = readTwilioSender(this.env);
    if (sender !== null) await sendWatchTexts(fetch, sender, texts);
    const nextCheck = listWatchedSensors(sql).length > 0 ? now + WATCH_CHECK_MS : null;
    const next = [nextExpiry, nextCheck].filter((at) => at !== null);
    if (next.length > 0) await this.ctx.storage.setAlarm(Math.min(...next));
  }

  /**
   * @param {string} phoneNumber
   * @param {string} sensor
   * @param {number} now
   */
  async recordWatch(phoneNumber, sensor, now) {
    recordWatch(this.ctx.storage.sql, phoneNumber, sensor, now);
    await this.scheduleAlarmBy(now + WATCH_CHECK_MS);
  }

  /** @param {import("./consents.js").Consent} consent */
  recordConsent(consent) {
    recordConsent(this.ctx.storage.sql, consent);
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  recordOptOut(phoneNumber, now) {
    recordOptOut(this.ctx.storage.sql, phoneNumber, now);
  }

  /** @param {string} phoneNumber */
  recordOptIn(phoneNumber) {
    recordOptIn(this.ctx.storage.sql, phoneNumber);
  }

  /** @param {string} phoneNumber */
  readTextingStatus(phoneNumber) {
    return readTextingStatus(this.ctx.storage.sql, phoneNumber);
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  claimIntroduction(phoneNumber, now) {
    return claimIntroduction(this.ctx.storage.sql, phoneNumber, now);
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  claimConfirmation(phoneNumber, now) {
    return claimConfirmation(this.ctx.storage.sql, phoneNumber, now);
  }

  /** @param {string} phoneNumber */
  releaseConfirmation(phoneNumber) {
    releaseConfirmation(this.ctx.storage.sql, phoneNumber);
  }

  /** @param {string} phoneNumber */
  forgetPhoneNumber(phoneNumber) {
    return forgetPhoneNumber(this.ctx.storage.sql, phoneNumber);
  }

  /**
   * @param {import("./sensor-reading.js").SensorReading} reading
   * @param {number} now
   */
  recordReading(reading, now) {
    recordReading(this.ctx.storage.sql, reading, now, DETECTION_SETTINGS);
  }

  /**
   * @param {string} sensor
   * @param {number} now
   */
  readMachineStatus(sensor, now) {
    return readMachineStatus(this.ctx.storage.sql, sensor, now, DETECTION_SETTINGS);
  }
}
