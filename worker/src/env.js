/**
 * What the Worker asks of its store. The Durable Object's methods return promises through its
 * binding; the tests' fake answers directly.
 * @typedef {object} Store
 * @property {(codeName: import("./attempts.js").CodeName, address: string, now: number) => Promise<number | null>} beginAttempt
 * @property {(attemptId: number) => Promise<void> | void} forgetAttempt
 * @property {(consent: import("./consents.js").Consent) => Promise<void> | void} recordConsent
 * @property {(phoneNumber: string, now: number) => Promise<void> | void} recordOptOut
 * @property {(phoneNumber: string) => Promise<void> | void} recordOptIn
 * @property {(phoneNumber: string) => Promise<number> | number} forgetPhoneNumber
 * @property {(phoneNumber: string) => Promise<import("./consents.js").TextingStatus> | import("./consents.js").TextingStatus} readTextingStatus
 * @property {(phoneNumber: string, codeHash: string, now: number) => Promise<void> | void} saveSiriCode
 * @property {(codeHash: string) => Promise<boolean> | boolean} isSiriCodeSaved
 * @property {(phoneNumber: string) => Promise<number> | number} forgetSiriCodes
 * @property {(phoneNumber: string, now: number) => Promise<boolean> | boolean} claimIntroduction
 * @property {(phoneNumber: string, now: number) => Promise<boolean> | boolean} claimConfirmation
 * @property {(phoneNumber: string, sensor: string, now: number) => Promise<void> | void} recordWatch
 * @property {(phoneNumber: string, now: number) => Promise<void> | void} recordWatchOffer
 * @property {(phoneNumber: string, now: number) => Promise<boolean> | boolean} claimWatchOffer
 * @property {(phoneNumber: string) => Promise<void> | void} releaseConfirmation
 * @property {(reading: import("./sensor-reading.js").SensorReading, now: number) => Promise<void> | void} recordReading
 * @property {(sensor: string, now: number) => Promise<import("./machine-status.js").MachineStatus> | import("./machine-status.js").MachineStatus} readMachineStatus
 * @property {(now: number) => Promise<import("./health.js").SensorSummary[]> | import("./health.js").SensorSummary[]} readSensorSummaries
 */

/**
 * The Worker's bindings, secrets and settings. ACCESS_CODE, ADMIN_CODE, BRIDGE_KEY, PHONE_NUMBER_KEY, TWILIO_AUTH_TOKEN, ANTHROPIC_API_KEY and the TWILIO_API_KEY ones are secrets;
 * BRAND_NAME, CONTACT_EMAIL, TEXTING_NUMBER, SHORTCUT_URL and TIME_ZONE are set on the Worker too, so the public repository names none.
 * @typedef {object} Env
 * @property {string} [ACCESS_CODE]
 * @property {string} [ADMIN_CODE] Only the owner's: lets them delete a number on request.
 * @property {string} [BRIDGE_KEY] Only the bridge's: lets it send readings.
 * @property {string} [PHONE_NUMBER_KEY] Encrypts stored phone numbers. Changing it makes every
 *   number already stored unreadable, so those people would have to sign up again.
 * @property {string} [BRAND_NAME]
 * @property {string} [CONTACT_EMAIL]
 * @property {string} [TEXTING_NUMBER] The Twilio number people text, like 212-555-0123.
 * @property {string} [OWNER_PHONE_NUMBER] Gets a text when a sensor goes quiet or its battery runs low,
 *   once it has signed up at /sms like everyone else.
 * @property {string} [SHORTCUT_URL] The iCloud link to the Siri shortcut, which asks for a
 *   person's Siri setup code when it is added. Without it, sign-up skips the Siri step.
 * @property {string} [TIME_ZONE] The household's IANA time zone, like America/Chicago.
 * @property {string} [TWILIO_AUTH_TOKEN]
 * @property {string} [TWILIO_ACCOUNT_SID] With the three below, lets the Worker send a text to confirm a sign-up.
 * @property {string} [TWILIO_API_KEY_SID]
 * @property {string} [TWILIO_API_KEY_SECRET]
 * @property {string} [TWILIO_MESSAGING_SERVICE_SID] The Messaging Service the texting campaign is registered on.
 * @property {string} [ANTHROPIC_API_KEY] Lets Claude word answers to fit the question; without it,
 *   answers keep the fixed wording.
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

/**
 * The time zone answers give times in: TIME_ZONE when it names a real zone, otherwise UTC.
 * @param {Env} env
 */
export function readTimeZone(env) {
  if (!env.TIME_ZONE) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: env.TIME_ZONE });
    return env.TIME_ZONE;
  } catch {
    return "UTC";
  }
}

/** Where shared shortcuts live, so a typo can't send people to some other site. */
const SHORTCUT_LINK_PREFIX = "https://www.icloud.com/shortcuts/";

/**
 * The link to the Siri shortcut, or null when SHORTCUT_URL isn't an iCloud shortcut link.
 * @param {Env} env
 */
export function readShortcutUrl(env) {
  const url = env.SHORTCUT_URL?.trim() ?? "";
  return url.startsWith(SHORTCUT_LINK_PREFIX) && url.length > SHORTCUT_LINK_PREFIX.length
    ? url
    : null;
}
