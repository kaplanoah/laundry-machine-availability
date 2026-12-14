import { DurableObject } from "cloudflare:workers";
import {
  FAILURE_WINDOW_MS,
  beginAttempt,
  createAttemptsTable,
  forgetAttempt,
  purgeOldAttempts,
} from "./attempts.js";
import { createConsentsTable, recordConsent } from "./consents.js";

/**
 * The Worker's one store, a SQLite Durable Object. It keeps recent wrong access codes and SMS consents,
 * and will keep the machines' readings and cycles.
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
   * @param {string} address
   * @param {number} now
   */
  async beginAttempt(address, now) {
    const attemptId = await beginAttempt(this.ctx.storage.sql, address, now);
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
}
