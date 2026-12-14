/**
 * What each refused access check tells the person filling in a page's form, its status, and whether
 * the code they typed stays in the field. A wrong code is cleared so it can be typed fresh.
 * @type {Record<Exclude<import("./gate.js").AccessOutcome, "allowed">, { status: number, errors: import("./pages.js").SignUpErrors, keepsCode: boolean }>}
 */
export const ACCESS_REFUSALS = {
  "not-set-up": {
    status: 503,
    errors: {
      form: "Sign-up isn't open yet: this service has no access code. Please try again later.",
    },
    keepsCode: true,
  },
  "held-off": {
    status: 429,
    errors: { code: "Too many wrong access codes. Please wait ten minutes and try again." },
    keepsCode: true,
  },
  "wrong-code": {
    status: 403,
    errors: { code: "That access code isn't right. Ask the person who runs this service for it." },
    keepsCode: false,
  },
};
