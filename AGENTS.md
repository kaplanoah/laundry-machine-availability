# AGENTS.md

Rules for anyone changing this repository, people and coding agents alike. Each rule says why it exists, and names the test or check that enforces it where one can. The selected CI reviewer checks pull requests against them.

## Privacy and security

The sensor sits in a shared space, the repository is public, and the people who sign up trust it with their phone numbers. These rules protect them.

- Nothing but the signal the detection needs ever leaves the sensor's chip: vibration, light and loudness summaries, per-band sound levels (each of 8 frequency bands' average, peak and spread over the window, and the strongest tone's frequency), the sensor's own stage guess, battery voltage, and the sensor's id. Raw audio is never stored, logged, or sent, not even briefly or in a debug build. The firmware turns sound into those numbers on the chip, keeps samples no longer than one 64 ms frame, and discards them; nothing finer than a band level over a frame may be added.
- The Worker never stores what it doesn't need. Clients are kept only as a hash of their address, and only as long as the rate limit needs them.
- Phone numbers are stored only encrypted, once, in `phone_numbers`. Every other table names a number by its id, a keyed hash (`worker/src/phone-numbers.js`). `worker/src/store.js` swaps numbers for ids on the way in, so the functions that write SQL take a `phoneId`, never a number. A new table with a `phone_number` column holds ids too.
- Every endpoint that answers about a machine needs the access code, or the asker's own Siri setup code, sent as an `Authorization: Bearer` header, never in an address. Siri setup codes are random, kept only as a hash (`worker/src/siri-codes.js`), at most `MAX_SIRI_CODES_PER_NUMBER` per number with the oldest dropped first, so signing up again never breaks a working shortcut, turned off only by the owner's Siri reset (`/admin/reset-siri`) or by deleting the number, and their wrong guesses count against the access code's limit. The one exception is Twilio's webhook, `/twilio`, which must carry a valid `X-Twilio-Signature` (`worker/src/twilio.js`) and answers only numbers that signed up and haven't texted STOP. `/health` answers without a code, so it says only whether each sensor is reporting and how its battery is, never a time, a reading, or the machine's status (`worker/src/health-check.js`). Readings come in only at `/readings`, with the `BRIDGE_KEY`, and `worker/src/sensor-reading.js` refuses any field beyond the ones listed above. Wrong codes are rate-limited per client and overall, separately for each code, so an attack on one can't lock out another (`worker/src/attempts.js`, through `checkCode` in `worker/src/gate.js`). Compare secrets only with `isAccessCodeCorrect` in `worker/src/access.js`, which takes constant time.
- The Worker texts only in reply to a signed-up number, plus one confirmation right after a sign-up, at most once per `CONFIRMATION_GAP_MS` (`worker/src/sign-up-confirmation.js`), and one text to someone who asked to hear when the washing machine is done (`worker/src/watches.js`), sent only while they are still signed up, and sensor alerts to the owner's `OWNER_PHONE_NUMBER` (`worker/src/health.js`), which must sign up like anyone else. It sends through a Twilio API key that can only create messages, and never logs a phone number or a text's words (`tests/private-logs.test.js`).
- Claude may reword a status answer (`worker/src/claude-phrasing.js`), but the Worker sends Anthropic only a text's words and the Worker's own status template (`worker/src/templates.js`), never a phone number or a fact, fills in the facts itself, and sends Claude's words only after `isTemplateSafe` and `isPhrasingSafe` in `worker/src/phrasing-check.js` passes them, falling back to the fixed sentence otherwise. Facts come only from the Worker. The brand opening, opt-out reminder and watch notes are never Claude's.
- Answers about the machines are never cached (`Cache-Control: no-store`), so no browser or proxy shows a stale status (`tests/answer.test.js`).
- The repository is public. Never commit secrets, access codes, tokens, Cloudflare account ids, real Worker addresses or workers.dev subdomains, phone numbers, or personal data. Use placeholders: `example` for a workers.dev subdomain, a run of one character, like `"7".repeat(32)`, for an id or token, 555-0100 to 555-0199 for a phone number, and `example.com` for an email. `tests/no-secrets.test.js` fails on a real one, or on a street address, in any tracked file.
- Secrets live only in Worker secrets (`wrangler secret put`) and the repository's `production` GitHub environment. Nothing a change logs or posts where the public can read it, like a workflow log or an issue, carries one.

## Code

- Keep code clean, consistent, reliable, readable, secure, and maintainable. Follow best practices; don't be clever.
- The code is plain JavaScript with types checked from JSDoc by `npm run typecheck`.
- Each file does one job, and each function does one thing that its name says. When a function both decides something and does I/O, split it: a plain function that decides, tested directly, and a thin handler that reads the request, calls it, and writes the response. For example, `replyToText` in `worker/src/incoming-text.js` decides the reply; `answerIncomingText` only checks and parses the webhook around it.
- Hand dependencies in rather than reaching for them: the clock as a `now` argument, the store as an argument (`openStore(env)` in a handler), SQL storage as `sql`, secrets as values. Only `worker/src/index.js` and the store's `alarm()` read `Date.now()`.
- Keep logic that doesn't need the Workers runtime out of files that import `cloudflare:workers`, so Node can test it. `worker/src/store.js` stays a thin wrapper over plain functions like those in `worker/src/attempts.js`.
- Share helpers rather than copy them: responses in `worker/src/responses.js`, request parsing in `worker/src/request.js`, code checks in `worker/src/gate.js`.
- Firmware follows the same bar: detection and feature math (loudness, sound band, vibration and light summaries, the stage guess, message packing) live in plain C++ files with no Arduino or radio headers, unit-tested on the host; the sketch only reads sensors, calls them, and sends.
- Start function names with a verb naming what they do. Name variables with full words.
- A rule or limit two places share lives in one place, like `MAX_FAILED_ATTEMPTS`.
- Comment only a non-obvious why, and keep comments true as the code changes.
- Messages people see say what went wrong and how to fix it, in plain words.
- Texts and Siri answers use no personal pronouns, like we, us, I or you (`tests/no-pronouns.test.js`). Only the consent sentence (`SMS_CONSENT_TEXT` in `worker/src/pages.js`) and Twilio's START and HELP replies keep the campaign's wording, and the reply to YES keeps the owner's chosen wording, "Got it. Will text you when this cycle finishes."
- Use [Tabler Icons](https://tabler.io/icons), outline style, for website icons. Keep the SVG shapes as published and name the icon with `data-tabler-icon`. The favicon puts the Tabler wash mark on a blue tile. `tests/icons.test.js` checks the markup against the pinned Tabler package in CI. Text drawn as shapes, like the step numbers in `worker/src/step-numbers.js`, is marked `data-font-glyph="inter"` instead.
- Use plain ASCII in code, comments, docs, and commit messages.

## Website

- Before changing a form field, read what Safari, Chrome, Firefox and the major password managers (iCloud Keychain, Google Password Manager, 1Password) document for it, and follow that. Autofill depends on their rules, not on what looks right in one browser.
- Show screenshots of any visual change, at phone size, before building it.
- Check layout by measuring it in real engines, not by matching CSS text. `tests/browser/` renders the pages in WebKit, Chromium and Firefox; CI runs it on every pull request.

## Tests

- Every behavior change comes with tests that fail without it, in the same pull request. Break the code a new test guards and watch it fail before pushing.
- Tests run in Node with `node:test`. Browser tests (`npm run test:browsers`) drive WebKit, Chromium and Firefox through Playwright. The store's SQLite is played by `node:sqlite` (`tests/fake-store.js`), so store logic is tested with real SQL.
- Tests never reach the network or a real Worker.

## Shipping a change

1. Work on a branch and open a pull request into `main`; never push to `main` directly.
2. Before pushing, run `npm run check` (format, lint, types, dead code, tests, browser tests, and a dry-run build).
3. Merge only when CI's `check` and `review` jobs are green and review comments are resolved. Squash-merge.
4. Merging deploys the live Worker once CI passes on `main` (`.github/workflows/deploy.yml`). Never deploy by hand.
5. CI skips automated review of changes to `.github/workflows/review.yml` or `scripts/review-provider.js`. Review those changes yourself.
