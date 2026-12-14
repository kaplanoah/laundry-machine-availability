// The part of the Workers runtime's own module that the store uses. It exists only in a Worker, so
// Node never imports it and Wrangler's bundle leaves it for the runtime.
declare module "cloudflare:workers" {
  export class DurableObject<Env = unknown> {
    constructor(ctx: DurableObjectState, env: Env);
    protected ctx: DurableObjectState;
    protected env: Env;
  }

  export interface DurableObjectState {
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
    storage: {
      sql: import("../worker/src/attempts.js").SqlStorage;
      transactionSync<T>(callback: () => T): T;
      getAlarm(): Promise<number | null>;
      setAlarm(scheduledTime: number): Promise<void>;
    };
  }
}
