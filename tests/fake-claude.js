/**
 * A stand-in for the Claude API, so tests never reach the network. It answers every request with
 * the given text and keeps each request's body to check what was sent.
 * @param {string} text
 * @param {{ stopReason?: string, status?: number }} [options]
 */
export function createFakeClaude(text, { stopReason = "end_turn", status = 200 } = {}) {
  /** @type {any[]} */
  const requests = [];
  /** @type {typeof fetch} */
  const fetcher = async (url, init) => {
    requests.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    if (status !== 200) {
      return new Response(JSON.stringify({ type: "error", error: { type: "api_error" } }), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    }
    return Response.json({
      id: "msg_" + "1".repeat(24),
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [{ type: "text", text }],
      stop_reason: stopReason,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
    });
  };
  return { fetcher, requests };
}
