/**
 * What the Worker asks of its store. The Durable Object's methods return promises through its
 * binding; the tests' fake answers directly.
 * @typedef {object} Store
 * @property {(client: string, now: number) => Promise<number> | number} countRecentFailures
 * @property {(client: string, now: number) => Promise<void> | void} recordFailure
 * @property {(consent: import("./consents.js").Consent) => Promise<void> | void} recordConsent
 * @property {(phoneNumber: string, now: number) => Promise<void> | void} recordOptOut
 * @property {(phoneNumber: string) => Promise<void> | void} recordOptIn
 * @property {(phoneNumber: string) => Promise<import("./consents.js").TextingStatus> | import("./consents.js").TextingStatus} readTextingStatus
 */

/**
 * The Worker's bindings, secrets and settings. ACCESS_CODE and TWILIO_AUTH_TOKEN are secrets;
 * BRAND_NAME and CONTACT_EMAIL are set on the Worker too, so the public repository names neither.
 * @typedef {object} Env
 * @property {string} [ACCESS_CODE]
 * @property {string} [BRAND_NAME]
 * @property {string} [CONTACT_EMAIL]
 * @property {string} [TWILIO_AUTH_TOKEN]
 * @property {{ getByName(name: string): Store }} STORE
 */

/** The one store object, which holds everything the Worker keeps. */
export const STORE_NAME = "laundry";
