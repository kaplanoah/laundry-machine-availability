/** Placeholder Twilio settings in the right shapes, for tests only. */
export const TWILIO_SENDER_ENV = {
  TWILIO_ACCOUNT_SID: `AC${"7".repeat(32)}`,
  TWILIO_API_KEY_SID: `SK${"8".repeat(32)}`,
  TWILIO_API_KEY_SECRET: "s".repeat(32),
  TWILIO_MESSAGING_SERVICE_SID: `MG${"9".repeat(32)}`,
};

/**
 * A stand-in for fetch that records each request and answers with the given status, or throws.
 * @param {number | Error} answer
 */
export function createFakeFetch(answer = 201) {
  /** @type {{ url: string, init: RequestInit }[]} */
  const requests = [];
  /** @type {typeof fetch} */
  const fetcher = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    if (answer instanceof Error) throw answer;
    return new Response("{}", { status: answer });
  };
  return { fetcher, requests };
}
