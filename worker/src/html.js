/** @type {Record<string, string>} */
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/**
 * Text made safe to place in HTML, as content or inside a quoted attribute.
 * @param {string} text
 */
export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

const STYLE = `
  body { font: 17px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 0 auto; padding: 1.5rem; color: #1a1a1a; }
  h1 { font-size: 1.6rem; line-height: 1.2; }
  h2 { font-size: 1.2rem; margin-top: 2rem; }
  label { display: block; margin-top: 1rem; font-weight: 600; }
  input[type="tel"], input[type="password"] { display: block; width: 100%; max-width: 20rem; font: inherit; padding: 0.4rem; margin-top: 0.25rem; }
  .check { display: flex; gap: 0.6rem; align-items: flex-start; font-weight: 400; }
  .check input { margin-top: 0.35rem; }
  button { margin-top: 1.5rem; font: inherit; padding: 0.5rem 1.2rem; }
  .error { color: #a00000; font-weight: 600; }
  footer { margin-top: 3rem; font-size: 0.9rem; color: #555; }
  @media (prefers-color-scheme: dark) { body { background: #111; color: #eee; } footer { color: #aaa; } .error { color: #ff7a7a; } a { color: #8ab4ff; } }
`;

/** Pages load nothing from anywhere and send forms only back to this Worker. */
const PAGE_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

/**
 * A whole page. `bodyHtml` must already be escaped.
 * @param {string} title
 * @param {string} bodyHtml
 * @param {number} [status]
 */
export function answerPage(title, bodyHtml, status = 200) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${bodyHtml}
<footer><a href="/privacy">Privacy Policy</a> &middot; <a href="/terms">Terms &amp; Conditions</a> &middot; <a href="/sms">Sign up for texts</a></footer>
</body>
</html>
`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // A sign-up page can show back the phone number someone typed, so nothing keeps a copy.
      "Cache-Control": "no-store",
      "Content-Security-Policy": PAGE_POLICY,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
