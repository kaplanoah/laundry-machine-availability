import { DurableObject } from "cloudflare:workers";
import { countRecentFailures, createAttemptsTable, recordFailure } from "./attempts.js";
import {
  createConsentsTable,
  readTextingStatus,
  recordConsent,
  recordOptIn,
  recordOptOut,
} from "./consents.js";

/**
 * The Worker's one store, a SQLite Durable Object. It keeps recent wrong access codes, SMS consents and
 * opt-outs, and will keep the machines' readings and cycles.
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
  }

  /**
   * @param {string} client
   * @param {number} now
   */
  countRecentFailures(client, now) {
    return countRecentFailures(this.ctx.storage.sql, client, now);
  }

  /**
   * @param {string} client
   * @param {number} now
   */
  recordFailure(client, now) {
    recordFailure(this.ctx.storage.sql, client, now);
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
}
