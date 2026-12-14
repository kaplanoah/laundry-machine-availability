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

/**
 * The Worker's one store, a SQLite Durable Object. It keeps recent wrong access codes, SMS consents and
 * opt-outs, and the machines' readings, detection state and cycles.
 */
export class LaundryStore extends DurableObject {
  /**
   * @param {import("cloudflare:workers").DurableObjectState} ctx
   * @param {unknown} env
   */
  constructor(ctx, env) {
    super(ctx, env);
    createAttemptsTable(ctx.storage.sql);
    createConsentsTable(ctx.storage.sql);
    createReadingsTables(ctx.storage.sql);
  }

  /**
   * @param {import("./attempts.js").CodeName} codeName
   * @param {string} address
   * @param {number} now
   */
  async beginAttempt(codeName, address, now) {
    const attemptId = await beginAttempt(this.ctx.storage.sql, codeName, address, now);
    // Forget each attempt once its window ends, even if no one sends another code.
    if (attemptId !== null && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(now + FAILURE_WINDOW_MS);
    }
    return attemptId;
  }

  /** @param {number} attemptId */
  forgetAttempt(attemptId) {
    forgetAttempt(this.ctx.storage.sql, attemptId);
  }

  async alarm() {
    const nextExpiry = purgeOldAttempts(this.ctx.storage.sql, Date.now());
    if (nextExpiry !== null) await this.ctx.storage.setAlarm(nextExpiry);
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
