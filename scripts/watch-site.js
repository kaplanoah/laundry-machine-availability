// Run on a schedule by .github/workflows/watch.yml: checks the live site and its sensors, and
// keeps one open issue for each problem, which closes once it's right again (site-issues.js).
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { checkSite } from "./check-site.js";
import { closeIssue, createGitHub, listOpenIssues, openIssue } from "./github-issues.js";
import { listFindings, planIssues } from "./site-issues.js";

const RECHECK_DELAY_MS = 60_000;

/**
 * Carries out one step, and says what it did.
 * @param {import("./site-issues.js").IssueStep} step
 * @param {import("./github-issues.js").GitHub} github
 */
async function takeStep(step, github) {
  if (step.action === "keep") return `::warning::${step.title}: #${step.number} is still open`;
  if (step.action === "open") {
    const number = await openIssue(github, step.title, step.body);
    return `::warning::${step.title}: opened #${number}`;
  }
  await closeIssue(github, step.number, step.comment);
  return `Closed #${step.number}, "${step.title}"`;
}

/**
 * @param {object} options
 * @param {string} options.siteUrl
 * @param {string} options.repository As owner/name.
 * @param {string} options.token
 * @param {string} options.runUrl
 * @param {typeof fetch} options.fetcher
 * @param {() => Promise<void>} options.pause Waits before asking a failing site again.
 * @returns {Promise<string[]>} A line for each thing it found or did.
 */
export async function watchSite({ siteUrl, repository, token, runUrl, fetcher, pause }) {
  const github = createGitHub({ repository, token, fetcher });
  const check = await checkSite({ siteUrl, fetcher, attempts: 2, pause });
  const steps = planIssues(listFindings(check, runUrl), await listOpenIssues(github), runUrl);
  const lines = [check.status === "down" ? `Site: ${check.reason}` : "Site: answering"];
  if (check.status === "answering") {
    for (const { sensor, reporting, batteryLow } of check.sensors) {
      const battery = batteryLow ? "battery low" : "battery fine";
      lines.push(`Sensor ${sensor}: ${reporting ? "reporting" : "not reporting"}, ${battery}`);
    }
  }
  for (const step of steps) lines.push(await takeStep(step, github));
  return lines;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const siteUrl = process.env.SITE_URL ?? "";
  if (!URL.canParse(siteUrl)) {
    console.log(
      "::error::The production environment has no SITE_URL secret, like https://example.com, so nothing was checked. See Uptime watch in the README.",
    );
    process.exit(1);
  }
  const lines = await watchSite({
    siteUrl,
    repository: String(process.env.GITHUB_REPOSITORY),
    token: String(process.env.GH_TOKEN),
    runUrl: String(process.env.RUN_URL),
    fetcher: fetch,
    pause: () => wait(RECHECK_DELAY_MS),
  });
  for (const line of lines) console.log(line);
}
