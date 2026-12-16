/** What the sign-up form says when the access code field is empty. */
export const MISSING_ACCESS_CODE = "Enter the household access code.";

/**
 * What each refused access check tells the person filling in a page's form and its status.
 * @type {Record<Exclude<import("./gate.js").AccessOutcome, "allowed">, { status: number, errors: import("./sign-up-pages.js").SignUpErrors }>}
 */
export const ACCESS_REFUSALS = {
  "not-set-up": {
    status: 503,
    errors: {
      form: "Sign-up isn't open yet: this service has no access code. Please try again later.",
    },
  },
  "held-off": {
    status: 429,
    errors: { code: "Too many wrong access codes. Please wait ten minutes and try again." },
  },
  "no-code": {
    status: 400,
    errors: { code: MISSING_ACCESS_CODE },
  },
  "wrong-code": {
    status: 403,
    errors: { code: "That access code isn't right. Check it with the household and try again." },
  },
};
