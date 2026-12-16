// Lists, opens and closes this repository's issues through GitHub's REST API.

const API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 10_000;
const PAGE_SIZE = 100;

/**
 * @typedef {object} Issue
 * @property {number} number
 * @property {string} title
 * @property {unknown} [pull_request] Set when GitHub lists a pull request among issues.
 */

/**
 * A REST client for one repository.
 * @param {object} options
 * @param {string} options.repository As owner/name.
 * @param {string} options.token
 * @param {typeof fetch} options.fetcher
 */
export function createGitHub({ repository, token, fetcher }) {
  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown }} [request]
   */
  return async (path, { method = "GET", body } = {}) => {
    const response = await fetcher(`${API}/repos/${repository}${path}`, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${method} ${path}`);
    return response.json();
  };
}

/** @typedef {ReturnType<typeof createGitHub>} GitHub */

/**
 * Every open issue, a page at a time.
 * @param {GitHub} github
 * @returns {Promise<Issue[]>}
 */
export async function listOpenIssues(github) {
  /** @type {Issue[]} */
  const issues = [];
  for (let page = 1; ; page++) {
    const batch = await github(`/issues?state=open&per_page=${PAGE_SIZE}&page=${page}`);
    issues.push(...batch);
    if (batch.length < PAGE_SIZE) return issues;
  }
}

/**
 * @param {GitHub} github
 * @param {string} title
 * @param {string} body
 * @returns {Promise<number>} The new issue's number.
 */
export async function openIssue(github, title, body) {
  const created = await github("/issues", { method: "POST", body: { title, body } });
  return created.number;
}

/**
 * @param {GitHub} github
 * @param {number} number
 * @param {string} comment
 */
export async function closeIssue(github, number, comment) {
  await github(`/issues/${number}/comments`, { method: "POST", body: { body: comment } });
  await github(`/issues/${number}`, {
    method: "PATCH",
    body: { state: "closed", state_reason: "completed" },
  });
}
