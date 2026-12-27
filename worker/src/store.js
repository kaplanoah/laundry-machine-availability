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
import {
  createReadingsTables,
  findNextReadingExpiry,
  purgeOldReadings,
  readMachineStatus,
  recordReading,
} from "./readings.js";
import { readTimeZone } from "./env.js";
import {
  collectHealthTexts,
  createAlertsTable,
  findNextHealthCheck,
  needsHealthCheck,
  readSensorSummaries,
} from "./health.js";
import { normalizeUsPhoneNumber } from "./phone.js";
import {
  createPendingTextsTable,
  findNextTextAttempt,
  forgetPendingTexts,
  queueTexts,
  sendPendingTexts,
} from "./pending-texts.js";
import {
  createPhoneNumbersTable,
  derivePhoneKeys,
  encryptPhoneNumbers,
  readPhoneNumber,
  savePhoneNumber,
  writePhoneId,
} from "./phone-numbers.js";
import {
  createSiriCodesTable,
  forgetSiriCodes,
  isSiriCodeSaved,
  saveSiriCode,
} from "./siri-codes.js";
import { readTwilioSender } from "./twilio-send.js";
import { collectWatchTexts } from "./watch-texts.js";
import {
  WATCH_CHECK_MS,
  WATCH_OFFER_MS,
  claimWatchOffer,
  createWatchesTable,
  listWatchedSensors,
  purgeOldWatchOffers,
  recordWatch,
  recordWatchOffer,
} from "./watches.js";

/**
 * The Worker's one store, a SQLite Durable Object. It keeps recent wrong access codes, phone numbers (encrypted), SMS consents
 * and opt-outs, hashes of Siri setup codes, open watches, and the machines' readings, detection state and cycles.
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
    createAlertsTable(ctx.storage.sql);
    createPendingTextsTable(ctx.storage.sql);
    createSiriCodesTable(ctx.storage.sql);
    createPhoneNumbersTable(ctx.storage.sql);
    this.phoneKeys = derivePhoneKeys(env.PHONE_NUMBER_KEY ?? "");
    ctx.storage.transactionSync(() => encryptPhoneNumbers(ctx.storage.sql, this.phoneKeys));
    // Readings saved before expiry alarms were added still need a wakeup.
    const nextReadingExpiry = findNextReadingExpiry(ctx.storage.sql);
    if (nextReadingExpiry !== null) {
      void ctx.blockConcurrencyWhile(() => this.scheduleAlarmBy(nextReadingExpiry));
    }
    // The removed washing machine page kept a sign-in secret here; nothing needs it now.
    ctx.storage.sql.exec("DROP TABLE IF EXISTS secrets");
  }

  /** @param {string} phoneNumber */
  writePhoneId(phoneNumber) {
    return writePhoneId(this.phoneKeys, phoneNumber);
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

  // Wakes to forget old attempts and offers, text watchers and check the sensors' health, and rings again
  // by the next time any of them needs a look.
  async alarm() {
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    const nextExpiry = purgeOldAttempts(sql, now);
    const ownerNumber = normalizeUsPhoneNumber(this.env.OWNER_PHONE_NUMBER ?? "");
    const owner = ownerNumber === null ? null : this.writePhoneId(ownerNumber);
    const timeZone = readTimeZone(this.env);
    purgeOldReadings(sql, now);
    const nextOfferExpiry = purgeOldWatchOffers(sql, now);
    this.ctx.storage.transactionSync(() => {
      queueTexts(sql, collectWatchTexts(sql, now, DETECTION_SETTINGS), false, now);
      if (owner !== null) {
        queueTexts(
          sql,
          collectHealthTexts(sql, owner, now, DETECTION_SETTINGS, timeZone),
          true,
          now,
        );
      }
    });
    await sendPendingTexts(
      sql,
      now,
      fetch,
      readTwilioSender(this.env),
      owner,
      (phoneId) => readPhoneNumber(sql, this.phoneKeys, phoneId),
      (at) => this.scheduleAlarmBy(at),
    );
    const nextWatchCheck = listWatchedSensors(sql).length > 0 ? now + WATCH_CHECK_MS : null;
    const nextHealthCheck =
      owner === null ? null : findNextHealthCheck(sql, now, DETECTION_SETTINGS);
    const next = [
      nextExpiry,
      nextOfferExpiry,
      nextWatchCheck,
      nextHealthCheck,
      findNextReadingExpiry(sql),
      findNextTextAttempt(sql),
    ].filter((at) => at !== null);
    if (next.length > 0) await this.scheduleAlarmBy(Math.min(...next));
  }

  /**
   * @param {string} phoneNumber
   * @param {string} sensor
   * @param {number} now
   */
  async recordWatch(phoneNumber, sensor, now) {
    recordWatch(this.ctx.storage.sql, this.writePhoneId(phoneNumber), sensor, now);
    await this.scheduleAlarmBy(now + WATCH_CHECK_MS);
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  async recordWatchOffer(phoneNumber, now) {
    recordWatchOffer(this.ctx.storage.sql, this.writePhoneId(phoneNumber), now);
    // Delete the offer once it can't be answered, even if the number never texts again.
    await this.scheduleAlarmBy(now + WATCH_OFFER_MS);
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  claimWatchOffer(phoneNumber, now) {
    return claimWatchOffer(this.ctx.storage.sql, this.writePhoneId(phoneNumber), now);
  }

  /** @param {import("./consents.js").Consent} consent */
  recordConsent({ phoneNumber, consentedAt, consentText }) {
    const { sql } = this.ctx.storage;
    this.ctx.storage.transactionSync(() => {
      const phoneId = savePhoneNumber(sql, this.phoneKeys, phoneNumber);
      recordConsent(sql, { phoneId, consentedAt, consentText });
    });
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  recordOptOut(phoneNumber, now) {
    const { sql } = this.ctx.storage;
    const phoneId = this.writePhoneId(phoneNumber);
    this.ctx.storage.transactionSync(() => {
      recordOptOut(sql, phoneId, now);
      forgetPendingTexts(sql, phoneId);
    });
  }

  /** @param {string} phoneNumber */
  recordOptIn(phoneNumber) {
    recordOptIn(this.ctx.storage.sql, this.writePhoneId(phoneNumber));
  }

  /**
   * @param {string} phoneNumber
   * @param {string} codeHash
   * @param {number} now
   */
  saveSiriCode(phoneNumber, codeHash, now) {
    saveSiriCode(this.ctx.storage.sql, this.writePhoneId(phoneNumber), codeHash, now);
  }

  /** @param {string} codeHash */
  isSiriCodeSaved(codeHash) {
    return isSiriCodeSaved(this.ctx.storage.sql, codeHash);
  }

  /** @param {string} phoneNumber */
  forgetSiriCodes(phoneNumber) {
    return forgetSiriCodes(this.ctx.storage.sql, this.writePhoneId(phoneNumber));
  }

  /** @param {string} phoneNumber */
  readTextingStatus(phoneNumber) {
    return readTextingStatus(this.ctx.storage.sql, this.writePhoneId(phoneNumber));
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  claimIntroduction(phoneNumber, now) {
    return claimIntroduction(this.ctx.storage.sql, this.writePhoneId(phoneNumber), now);
  }

  /**
   * @param {string} phoneNumber
   * @param {number} now
   */
  claimConfirmation(phoneNumber, now) {
    return claimConfirmation(this.ctx.storage.sql, this.writePhoneId(phoneNumber), now);
  }

  /** @param {string} phoneNumber */
  releaseConfirmation(phoneNumber) {
    releaseConfirmation(this.ctx.storage.sql, this.writePhoneId(phoneNumber));
  }

  /** @param {string} phoneNumber */
  forgetPhoneNumber(phoneNumber) {
    const { sql } = this.ctx.storage;
    const phoneId = this.writePhoneId(phoneNumber);
    return this.ctx.storage.transactionSync(
      () => forgetPhoneNumber(sql, phoneId) + forgetPendingTexts(sql, phoneId),
    );
  }

  /**
   * @param {import("./sensor-reading.js").SensorReading} reading
   * @param {number} now
   */
  async recordReading(reading, now) {
    const sql = this.ctx.storage.sql;
    recordReading(sql, reading, now, DETECTION_SETTINGS);
    // Ring when this sensor would count as offline, or now if the reading changes an alert.
    const checkAt = needsHealthCheck(sql, reading) ? now : now + DETECTION_SETTINGS.offlineAfterMs;
    const expiryAt = findNextReadingExpiry(sql);
    await this.scheduleAlarmBy(expiryAt === null ? checkAt : Math.min(checkAt, expiryAt));
  }

  /**
   * @param {string} sensor
   * @param {number} now
   */
  readMachineStatus(sensor, now) {
    return readMachineStatus(this.ctx.storage.sql, sensor, now, DETECTION_SETTINGS);
  }

  /** @param {number} now */
  readSensorSummaries(now) {
    return readSensorSummaries(this.ctx.storage.sql, now, DETECTION_SETTINGS);
  }
}
