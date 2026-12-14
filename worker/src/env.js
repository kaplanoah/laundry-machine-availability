/**
 * What the Worker asks of its store. The Durable Object's methods return promises through its
 * binding; the tests' fake answers directly.
 * @typedef {object} Store
 * @property {(address: string, now: number) => Promise<number | null>} beginAttempt
 * @property {(attemptId: number) => Promise<void> | void} forgetAttempt
 * @property {(consent: import("./consents.js").Consent) => Promise<void> | void} recordConsent
 * @property {(phoneNumber: string, now: number) => Promise<void> | void} recordOptOut
 * @property {(phoneNumber: string) => Promise<void> | void} recordOptIn
 * @property {(phoneNumber: string) => Promise<number> | number} forgetPhoneNumber
 * @property {(phoneNumber: string) => Promise<import("./consents.js").TextingStatus> | import("./consents.js").TextingStatus} readTextingStatus
 * @property {(reading: import("./sensor-reading.js").SensorReading, now: number) => Promise<void> | void} recordReading
 */

/**
 * The Worker's bindings, secrets and settings. ACCESS_CODE, ADMIN_CODE, BRIDGE_KEY and TWILIO_AUTH_TOKEN are secrets;
 * BRAND_NAME and CONTACT_EMAIL are set on the Worker too, so the public repository names neither.
 * @typedef {object} Env
 * @property {string} [ACCESS_CODE]
 * @property {string} [ADMIN_CODE] Only the owner's: lets them delete a number on request.
 * @property {string} [BRIDGE_KEY] Only the bridge's: lets it send readings.
 * @property {string} [BRAND_NAME]
 * @property {string} [CONTACT_EMAIL]
 * @property {string} [TWILIO_AUTH_TOKEN]
 * @property {{ getByName(name: string): Store }} STORE
 */

/** The one store object, which holds everything the Worker keeps. */
const STORE_NAME = "laundry";

/**
 * The store, the one place the Worker keeps anything.
 * @param {Env} env
 */
export function openStore(env) {
  return env.STORE.getByName(STORE_NAME);
}
