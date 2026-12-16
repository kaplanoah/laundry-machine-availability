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
 * The pages' colors, light and dark. Text and links keep 4.5:1 contrast with the page and the
 * card, and field borders and the focus ring 3:1 with both (WCAG 2.2, 1.4.3 and 1.4.11), which
 * `tests/html.test.js` checks. The rule only separates things already set apart by space or text,
 * so it needs no contrast.
 */
export const PALETTES = {
  light: {
    background: "#eff2f7",
    field: "#ffffff",
    text: "#17253c",
    muted: "#4d5b73",
    rule: "#ced8e8",
    border: "#73819b",
    accent: "#2149a5",
    accentHover: "#163c8c",
    onAccent: "#ffffff",
    tint: "#eaf0fc",
    error: "#9b242a",
  },
  dark: {
    background: "#111722",
    field: "#1a2332",
    text: "#eaf0fd",
    muted: "#b5c2da",
    rule: "#3b4a62",
    border: "#8596b3",
    accent: "#a9c3ff",
    accentHover: "#c4d5ff",
    onAccent: "#14213d",
    tint: "#273955",
    error: "#ffaaa9",
  },
};

/** @param {typeof PALETTES.light} palette */
function writeColors(palette) {
  return Object.entries(palette)
    .map(([name, color]) => `--${name}: ${color};`)
    .join(" ");
}

const STYLE = `
  @font-face { font-family: Inter; src: url("/fonts/inter.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }
  :root { color-scheme: light dark; ${writeColors(PALETTES.light)} }
  @media (prefers-color-scheme: dark) { :root { ${writeColors(PALETTES.dark)} } }
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; padding: clamp(1rem, 4vw, 2rem); font-family: Inter, system-ui, sans-serif; line-height: 1.5; color: var(--text); background: var(--background); overflow-wrap: anywhere; }
  main { max-width: 40rem; margin-inline: auto; }
  h1 { font-size: clamp(1.5rem, 4vw, 1.8rem); line-height: 1.15; letter-spacing: -0.03em; }
  h2 { font-size: 1.15rem; margin-top: 2rem; }
  a { color: var(--accent); text-underline-offset: 0.15em; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
  h1:focus, main:focus, .error-summary:focus { outline: none; }
  .skip-link { position: absolute; top: 0.5rem; left: 0.5rem; padding: 0.65rem 1rem; background: var(--field); transform: translateY(-200%); }
  .skip-link:focus { transform: none; }
  .screen { max-width: 30rem; margin-inline: auto; padding: clamp(1rem, 3vw, 1.5rem); background: var(--field); border: 1px solid var(--rule); border-radius: 14px; }
  .screen + .screen { margin-top: 1rem; }
  .screen h1, .screen h2, .screen p { margin: 0; }
  .screen h1 + p, .screen p + p { margin-top: 0.6rem; }
  .progress { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; margin: 0 0 1.4rem; padding: 0; list-style: none; text-align: center; color: var(--muted); font-size: 0.8125rem; font-weight: 500; letter-spacing: 0.01em; }
  .progress li { position: relative; display: grid; justify-items: center; gap: 0.4rem; }
  .progress li:not(:last-child)::after { content: ""; position: absolute; top: calc(0.75rem - 0.5px); left: calc(50% + 0.75rem + 6px); right: calc(-50% + 0.75rem + 6px); height: 1px; background: var(--rule); }
  .progress li.done::after { background: var(--accent); }
  .progress [aria-current="step"] { color: var(--accent); font-weight: 600; }
  .step-mark { display: inline-grid; place-items: center; width: 1.5rem; height: 1.5rem; border: 1px solid var(--rule); border-radius: 50%; background: var(--field); color: var(--muted); font-size: 0.71875rem; font-weight: 600; line-height: 1; }
  .step-number { display: block; font-variant-numeric: tabular-nums; text-box: trim-both cap alphabetic; }
  .progress [aria-current="step"] .step-mark { border-color: var(--accent); background: var(--accent); color: var(--onAccent); }
  .done .step-mark { border: 1.5px solid var(--accent); color: var(--accent); }
  .step-icon { width: 0.85rem; height: 0.85rem; }
  .error-summary { margin-top: 1rem; padding: 0.75rem 0.9rem; border: 2px solid var(--error); border-radius: 8px; color: var(--error); }
  .screen .error-summary h2 { margin: 0; font-size: 1rem; }
  .error-summary ul { margin: 0.3rem 0 0; padding-inline-start: 1.2rem; }
  .error-summary a { color: var(--error); text-decoration: none; }
  .error-summary a:hover { text-decoration: underline; }
  .field { margin-top: 1rem; }
  .field label { display: block; margin-bottom: 0.25rem; font-weight: 650; }
  input[type="tel"], input[type="password"] { -webkit-appearance: none; appearance: none; display: block; width: 100%; min-height: 44px; padding: 0.5rem 0.65rem; font: inherit; color: var(--text); background: var(--field); border: 1px solid var(--border); border-radius: 7px; }
  input[type="tel"]:focus, input[type="password"]:focus { outline: none; border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  input[aria-invalid="true"] { border-color: var(--error); }
  input[type="tel"][aria-invalid="true"]:not(:focus), input[type="password"][aria-invalid="true"]:not(:focus) { box-shadow: inset 0 0 0 1px var(--error); }
  .check { display: flex; gap: 0.6rem; margin-top: 1rem; font-size: 0.9375rem; }
  .field + .check { margin-top: 1.5rem; }
  .check input { -webkit-appearance: none; appearance: none; flex: none; position: relative; width: 1.5rem; height: 1.5rem; margin: 0; background: var(--field); border: 1.5px solid var(--border); border-radius: 4px; }
  .check input:checked { background: var(--accent); border-color: var(--accent); }
  .check input:checked::after { content: ""; position: absolute; left: 50%; top: 50%; width: 1.15rem; height: 1.15rem; transform: translate(-50%, -50%); background: var(--onAccent); mask: url("/icons/check.svg") center / contain no-repeat; }
  .error { margin-top: 0.3rem; color: var(--error); font-size: 0.875rem; font-weight: 600; }
  .button { display: flex; gap: 0.5rem; width: 100%; min-height: 46px; margin-top: 1.25rem; align-items: center; justify-content: center; padding: 0.55rem 0.75rem; border: 0; border-radius: 8px; background: var(--accent); color: var(--onAccent); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  .button:hover { background: var(--accentHover); }
  .action-icon { flex: none; width: 1.25rem; height: 1.25rem; }
  .skip { display: flex; width: 100%; min-height: 44px; margin-top: 0.5rem; align-items: center; justify-content: center; border: 0; background: none; color: var(--accent); font: inherit; font-size: 0.9375rem; font-weight: 500; cursor: pointer; }
  .skip:hover { text-decoration: underline; text-underline-offset: 0.15em; }
  .screen .code { margin-top: 1rem; padding: 0.7rem 0.9rem; border-radius: 8px; background: var(--tint); font: 650 clamp(1rem, 5vw, 1.5rem) / 1.3 ui-monospace, monospace; letter-spacing: 0.04em; white-space: nowrap; text-align: center; user-select: all; }
  .screen .tint { margin-top: 1rem; padding: 0.8rem 0.9rem; border-radius: 8px; background: var(--tint); }
  .screen .tint + p { margin-top: 1rem; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  footer { max-width: 40rem; margin: 1.25rem auto 0; color: var(--muted); font-size: 0.875rem; }
  footer nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 1.25rem; }
  footer a { display: inline-flex; align-items: center; min-height: 44px; color: inherit; }
  @media (forced-colors: active) {
    .button, .error-summary { border: 2px solid ButtonText; }
    input[type="tel"]:focus, input[type="password"]:focus { outline: 2px solid Highlight; }
    .check input { appearance: auto; }
    .check input:checked::after { content: none; }
  }
`;

/** Allow the site's own icons, font and setup script, and its forms, while blocking everything else. */
const PAGE_POLICY =
  "default-src 'none'; img-src 'self'; font-src 'self'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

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
<script src="/setup.js" defer></script>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
<main id="main" tabindex="-1">
${bodyHtml}
</main>
<footer><nav aria-label="Footer"><a href="/privacy">Privacy Policy</a> <a href="/terms">Terms &amp; Conditions</a></nav></footer>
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
