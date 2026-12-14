import { DurableObject } from "cloudflare:workers";
import { countRecentFailures, createAttemptsTable, recordFailure } from "./attempts.js";

/**
 * The Worker's one store, a SQLite Durable Object. It keeps recent wrong access codes now, and will
 * keep the machines' readings and cycles.
 */
export class LaundryStore extends DurableObject {
  /**
   * @param {import("cloudflare:workers").DurableObjectState} ctx
   * @param {unknown} env
   */
  constructor(ctx, env) {
    super(ctx, env);
    createAttemptsTable(ctx.storage.sql);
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
}
