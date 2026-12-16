import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import icons from "@tabler/icons" with { type: "json" };
import { readTextFiles } from "./repo-files.js";

/** @type {Record<string, { styles: { outline?: unknown } }>} */
const TABLER_ICONS = icons;

const WEBSITE_SOURCE = /^worker\/.*\.(css|html|[cm]?js|svg)$/i;
const FAVICON = "worker/public/favicon.svg";

/** @param {string} markup */
function readShape(markup) {
  return markup
    .replace(/<(metadata|title|desc)\b[^>]*>[\s\S]*?<\/\1>/g, "")
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*\/>/g, "/>")
    .replace(/>\s+</g, "><")
    .trim();
}

/**
 * Whether an SVG draws text in the site's font rather than an icon, like the step numbers in
 * `worker/src/step-numbers.js`.
 * @param {string} attributes The SVG's opening tag.
 */
function isFontGlyph(attributes) {
  return /\bdata-font-glyph="inter"/.test(attributes);
}

/**
 * @param {string} svg
 * @param {string} file
 */
function describeIconProblem(svg, file) {
  const opening = svg.slice(0, svg.indexOf(">") + 1);
  let attributes = opening;
  let shape = readShape(svg.slice(opening.length, -"</svg>".length));
  if (file === FAVICON) {
    const tile = shape.match(/^<rect\b[^>]*\/><g\b([^>]*)>([\s\S]*)<\/g>$/);
    if (!tile) return "the favicon needs one blue tile and the Tabler wash icon";
    [, attributes, shape] = tile;
  } else if (!/\bviewBox=/.test(attributes) || isFontGlyph(attributes)) {
    return null;
  }
  const [, , name] = attributes.match(/\bdata-tabler-icon=(["'])([a-z0-9-]+)\1/) ?? [];
  if (!name || !Object.hasOwn(TABLER_ICONS, name) || !TABLER_ICONS[name].styles.outline) {
    return "name a Tabler outline icon with data-tabler-icon";
  }
  if (file === FAVICON && name !== "wash") return "use the Tabler wash icon for the favicon";
  const published = readFileSync(
    new URL(import.meta.resolve(`@tabler/icons/outline/${name}.svg`)),
    "utf8",
  );
  const publishedShape = readShape(
    published.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, ""),
  );
  return shape === publishedShape ? null : `the shapes do not match Tabler's ${name} outline icon`;
}

/** @param {{path: string, text: string}} file */
function listIconProblems({ path, text }) {
  const direct = [...text.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(({ 0: svg, index }) => ({
    svg,
    index,
  }));
  const encoded = [
    ...text.matchAll(/url\(\s*(["']?)data:image\/svg\+xml([^,]*),(.+?)\1\s*\)/g),
  ].map((match) => ({
    index: match.index,
    svg: match[2].endsWith(";base64")
      ? Buffer.from(match[3], "base64").toString("utf8")
      : decodeURIComponent(match[3]),
  }));
  return [...direct, ...encoded].flatMap(({ svg, index }) => {
    const problem = describeIconProblem(svg, path);
    const line = text.slice(0, index).split("\n").length;
    return problem ? [`${path}:${line} ${problem}`] : [];
  });
}

test("website icons use the published shapes of their named Tabler outline icon", () => {
  assert.deepEqual(
    readTextFiles()
      .filter(({ path }) => WEBSITE_SOURCE.test(path))
      .flatMap(listIconProblems),
    [],
  );
});

test("rejects modified paths, unnamed icons, and extra shapes in inline or encoded SVGs", () => {
  const check =
    '<svg viewBox="0 0 24 24" data-tabler-icon="check"><path d="M5 12l5 5l10 -10" /></svg>';
  const changed = check.replace("M5 12", "M4 12");
  const unnamed = check.replace(' data-tabler-icon="check"', "");
  const extra = check.replace("</svg>", '<circle cx="12" cy="12" r="3"/></svg>');
  assert.equal(describeIconProblem(check, "worker/public/check.svg"), null);
  assert.match(describeIconProblem(changed, "worker/public/check.svg") ?? "", /do not match/);
  assert.match(describeIconProblem(unnamed, "worker/public/check.svg") ?? "", /name a Tabler/);
  assert.match(describeIconProblem(extra, "worker/public/check.svg") ?? "", /do not match/);
  const glyph = unnamed.replace("<svg ", '<svg data-font-glyph="inter" ');
  assert.equal(describeIconProblem(glyph, "worker/public/check.svg"), null);
  assert.match(
    listIconProblems({
      path: "worker/public/style.css",
      text: `mask: url("data:image/svg+xml,${encodeURIComponent(changed)}")`,
    })[0],
    /do not match/,
  );
});
