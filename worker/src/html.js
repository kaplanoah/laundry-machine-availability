/** @type {Record<string, string>} */
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/**
 * Text made safe to place in HTML, as content or inside a quoted attribute.
 * @param {string} text
 */
export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/**
 * The pages' colors, light and dark. Text and links keep 4.5:1 contrast with the background, and
 * field borders and the focus ring 3:1 with both the background and the field (WCAG 2.2, 1.4.3 and
 * 1.4.11), which `tests/html.test.js` checks.
 */
export const PALETTES = {
  light: {
    background: "#ffffff",
    field: "#ffffff",
    text: "#1a1a1a",
    muted: "#555555",
    border: "#8e8e93",
    accent: "#0b57d0",
    onAccent: "#ffffff",
    error: "#a00000",
  },
  dark: {
    background: "#111111",
    field: "#1c1c1c",
    text: "#eeeeee",
    muted: "#aaaaaa",
    border: "#9a9a9a",
    accent: "#8ab4ff",
    onAccent: "#111111",
    error: "#ff7a7a",
  },
};

/** @param {typeof PALETTES.light} palette */
function writeColors(palette) {
  return Object.entries(palette)
    .map(([name, color]) => `--${name}: ${color};`)
    .join(" ");
}

const STYLE = `
  :root { color-scheme: light dark; ${writeColors(PALETTES.light)} }
  @media (prefers-color-scheme: dark) { :root { ${writeColors(PALETTES.dark)} } }
  body { font: 17px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 0 auto; padding: 1.5rem; color: var(--text); background: var(--background); overflow-wrap: anywhere; }
  h1 { font-size: 1.6rem; line-height: 1.2; }
  h2 { font-size: 1.2rem; margin-top: 2rem; }
  a { color: var(--accent); text-underline-offset: 0.15em; }
  .skip-link { position: absolute; top: 0.5rem; left: 0.5rem; padding: 0.65rem 1rem; background: var(--field); transform: translateY(-200%); }
  .skip-link:focus { transform: none; }
  label { display: block; margin-top: 1rem; font-weight: 600; }
  input[type="tel"], input[type="password"] { -webkit-appearance: none; appearance: none; display: block; box-sizing: border-box; width: 100%; max-width: 20rem; font: inherit; color: var(--text); background: var(--field); border: 1px solid var(--border); border-radius: 8px; padding: 0.6rem 0.7rem; margin-top: 0.35rem; }
  .check { display: flex; gap: 0.75rem; align-items: flex-start; font-weight: 400; }
  .check input { -webkit-appearance: none; appearance: none; flex: none; position: relative; width: 1.5rem; height: 1.5rem; margin: 0.1rem 0 0; background: var(--field); border: 1.5px solid var(--border); border-radius: 4px; }
  input[aria-invalid="true"] { border-color: var(--error); }
  .check input:checked { background: var(--accent); border-color: var(--accent); }
  .check input:checked::after { content: ""; position: absolute; left: 50%; top: 50%; width: 1.15rem; height: 1.15rem; transform: translate(-50%, -50%); background: var(--onAccent); mask: url("/icons/check.svg") center / contain no-repeat; }
  input:focus-visible, button:focus-visible, a:focus-visible, .error-summary:focus { outline: 3px solid var(--accent); outline-offset: 2px; }
  input[type="tel"]:focus, input[type="password"]:focus { border-color: var(--accent); outline: 2px solid var(--accent); outline-offset: 1px; }
  button, .button { display: inline-block; margin-top: 1.5rem; font: inherit; font-weight: 600; padding: 0.6rem 1.4rem; color: var(--onAccent); background: var(--accent); border: 2px solid var(--accent); border-radius: 6px; text-decoration: none; }
  .button { font-size: 1.15rem; padding: 0.8rem 1.6rem; margin-top: 0.5rem; }
  .error { color: var(--error); font-weight: 600; margin: 0.4rem 0 0; }
  .error-summary { margin-top: 1rem; padding: 0.75rem 1rem; border: 2px solid var(--error); border-radius: 6px; }
  .error-summary h2 { margin: 0; }
  .error-summary ul { margin: 0.4rem 0 0; padding-inline-start: 1.25rem; }
  @media (forced-colors: active) {
    .check input { appearance: auto; }
    .check input:checked::after { content: none; }
  }
  footer nav { display: flex; flex-wrap: wrap; gap: 0 1rem; }
  footer a { display: inline-flex; align-items: center; min-height: 2rem; }
  footer { margin-top: 3rem; font-size: 0.9rem; color: var(--muted); }
`;

/** Allow the local favicon and forms while blocking external assets. */
const PAGE_POLICY =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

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
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
<style>${STYLE}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
<main id="main" tabindex="-1">
${bodyHtml}
</main>
<footer><nav aria-label="Footer"><a href="/privacy">Privacy Policy</a> <a href="/terms">Terms &amp; Conditions</a> <a href="/sms">Sign up for texts</a></nav></footer>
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
