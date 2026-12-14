/**
 * Status templates: answers with a placeholder like {start} where each fact goes, so wording and
 * facts stay apart. Claude rewords a template and never sees or writes a fact; the Worker fills
 * them in.
 */

const PLACEHOLDER = /\{([a-z_]+)\}/g;

/**
 * The placeholders a template uses, in order, repeats included.
 * @param {string} template
 */
export function listPlaceholders(template) {
  return [...template.matchAll(PLACEHOLDER)].map((match) => match[1]);
}

/**
 * The template with each placeholder replaced by its fact, or null when it names one there is no
 * fact for.
 * @param {string} template
 * @param {Record<string, string | undefined>} facts
 * @returns {string | null}
 */
export function fillTemplate(template, facts) {
  if (listPlaceholders(template).some((name) => facts[name] === undefined)) return null;
  return template.replace(PLACEHOLDER, (_, name) => String(facts[name]));
}
