const PROVIDER_LABELS = new Map([
  ["review-provider:claude", "claude"],
  ["review-provider:codex", "codex"],
]);

/**
 * GitHub lists PR events oldest first. Only the owner can set or clear an override.
 * @param {{ event: string, actor?: { login: string }, label?: { name: string } }[]} events
 * @param {string} owner
 * @param {string} defaultProvider
 */
export function selectReviewProvider(events, owner, defaultProvider) {
  if (defaultProvider !== "claude" && defaultProvider !== "codex") {
    throw new Error("TRUSTED_REVIEW_DEFAULT_PROVIDER must be claude or codex.");
  }
  const active = new Set();
  for (const event of events) {
    const provider = PROVIDER_LABELS.get(event.label?.name ?? "");
    if (provider === undefined || event.actor?.login !== owner) continue;
    if (event.event === "labeled") {
      active.delete(provider);
      active.add(provider);
    } else if (event.event === "unlabeled") {
      active.delete(provider);
    }
  }
  return [...active].at(-1) ?? defaultProvider;
}
