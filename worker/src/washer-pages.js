import { escapeHtml } from "./html.js";
import { SESSION_LASTS_MS } from "./session.js";

const SESSION_DAYS = SESSION_LASTS_MS / (24 * 60 * 60 * 1000);

/** What lets a phone keep the page on its home screen, with its own name and icon. */
export const HOME_SCREEN_HEAD = `<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icon.png">
<meta name="apple-mobile-web-app-title" content="Laundry">
<meta name="theme-color" content="#0b57d0">
`;

/**
 * The web app manifest that names the home-screen page and its icon.
 */
export function writeManifest() {
  return JSON.stringify({
    name: "Washing machine",
    short_name: "Laundry",
    start_url: "/washing-machine",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0b57d0",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" }],
  });
}

/**
 * The washer's status as of `checkedAt`. It doesn't reload itself, since a timed reload moves
 * screen readers back to the top (WCAG F41); opening it from the home screen or tapping "Check
 * now" gets a fresh one.
 * @param {string} statusSentence From writeStatusSentence.
 * @param {string} checkedAt When the status was read, like "7:42 PM".
 */
export function writeWasherPage(statusSentence, checkedAt) {
  return `<h1>Washing machine</h1>
<p class="status" role="status">${escapeHtml(statusSentence)}</p>
<p>Checked at ${escapeHtml(checkedAt)}.</p>
<p><a class="button" href="/washing-machine">Check now</a></p>
<h2>Keep it on your home screen</h2>
<p>On iPhone, tap Share in Safari, then Add to Home Screen. On Android, open Chrome's menu, then Add to Home screen.</p>`;
}

/**
 * Asks for the household access code once; after that the phone stays signed in.
 * @param {string | null} error What was wrong with the last try, or null on a first visit.
 */
export function writeWasherSignInPage(error) {
  const describedBy = error === null ? "" : ' aria-invalid="true" aria-describedby="code-error"';
  const errorHtml =
    error === null
      ? ""
      : `<p class="error" id="code-error" role="alert">${escapeHtml(error)}</p>\n`;
  return `<h1>Washing machine</h1>
<p>Enter the household access code once to see whether the washing machine is available. This phone stays signed in for ${SESSION_DAYS} days.</p>
<form method="post" action="/washing-machine">
<label for="code">Household access code</label>
<input type="password" id="code" name="code" autocomplete="current-password" required${describedBy}>
${errorHtml}<button type="submit">Check the washing machine</button>
</form>`;
}
