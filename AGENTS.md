# AGENTS.md

Rules for anyone changing this repository, people and coding agents alike. CI's Claude review checks pull requests against them.

## Privacy and security (never break these)

- The sensor sits in a shared laundry room. Nothing but the signal the detection needs ever leaves the sensor's chip: vibration, light and loudness summaries, battery voltage, and the sensor's id. Raw audio is never stored, logged, or sent, not even briefly or in a debug build. The firmware turns sound into a loudness number on the chip and discards the samples.
- The Worker never stores what it doesn't need. Clients are kept only as a hash of their address, and only as long as the rate limit needs them.
- Every endpoint that answers about a machine needs the access code, sent as an `Authorization: Bearer` header, never in an address. Wrong codes are rate-limited per client (`worker/src/answer.js`). Compare secrets only with `isAccessCodeCorrect` in `worker/src/access.js`, which takes constant time.
- Answers about the machines are never cached (`Cache-Control: no-store`).
- The repository is public. Never commit secrets, access codes, tokens, Cloudflare account ids, real Worker addresses or workers.dev subdomains, phone numbers, or personal data. Use placeholders: `example` for a workers.dev subdomain and a run of one character, like `"7".repeat(32)`, for an id or token. `tests/no-secrets.test.js` fails on a real one in any tracked file.
- Secrets live only in Worker secrets (`wrangler secret put`) and the repository's `production` and `beta` GitHub environments. Nothing a change logs or posts where the public can read it, like a workflow log or an issue, carries one.

## Code

- Keep code clean, consistent, reliable, readable, secure, and maintainable. Follow best practices; don't be clever.
- The code is plain JavaScript with types checked from JSDoc by `npm run typecheck`.
- Keep logic that doesn't need the Workers runtime out of files that import `cloudflare:workers`, so Node can test it. `worker/src/store.js` stays a thin wrapper over plain functions like those in `worker/src/attempts.js`.
- Start function names with a verb naming what they do. Name variables with full words.
- A rule or limit two places share lives in one place, like `MAX_FAILED_ATTEMPTS`.
- Comment only a non-obvious why, and keep comments true as the code changes.
- Messages people see say what went wrong and how to fix it, in plain words.
- Use plain ASCII in code, comments, docs, and commit messages.

## Tests

- Every behavior change comes with tests that fail without it, in the same pull request. Break the code a new test guards and watch it fail before pushing.
- Tests run in Node with `node:test`. The store's SQLite is played by `node:sqlite` (`tests/fake-attempt-log.js`), so store logic is tested with real SQL.
- Tests never reach the network or a real Worker.

## Shipping a change

1. Work on a branch and open a pull request into `main`; never push to `main` directly.
2. Before pushing, run `npm run check` (format, lint, types, dead code, tests, and a dry-run build).
3. Merge only when CI's `check` and `review` jobs are green and review comments are resolved. Squash-merge.
4. Merging deploys the live Worker once CI passes on `main` (`.github/workflows/deploy.yml`). Never deploy by hand.
5. To try a change before merging, push its branch to `beta`, which deploys the beta Worker with its own store and secrets. `beta` is a scratch branch: never commit to it or open a pull request from it.
6. The Claude review can't run on a pull request that changes `.github/workflows/review.yml`, and says so on the pull request. Review those changes yourself.
