import { createHmac } from "node:crypto";

/**
 * Signs a webhook request the way Twilio's docs describe, with Node's own HMAC, as a check on the
 * Worker's: the URL, then each field's name and value, sorted by name.
 * @param {string} url
 * @param {[string, string][]} fields
 * @param {string} authToken
 */
export function signLikeTwilio(url, fields, authToken) {
  const data =
    url +
    fields
      .toSorted(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0))
      .map(([name, value]) => name + value)
      .join("");
  return createHmac("sha1", authToken).update(data).digest("base64");
}
