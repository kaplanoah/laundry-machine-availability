import test from "node:test";
import assert from "node:assert/strict";
import { answerPage, PALETTES } from "../worker/src/html.js";

/**
 * WCAG 2.2's relative luminance of a #rrggbb color.
 * @param {string} color
 */
function findLuminance(color) {
  const channels = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * @param {string} first
 * @param {string} second
 */
function findContrast(first, second) {
  const [lighter, darker] = [findLuminance(first), findLuminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test("checks contrast the way WCAG does", () => {
  assert.equal(findContrast("#000000", "#ffffff"), 21);
  assert.equal(findContrast("#777777", "#777777"), 1);
});

for (const [scheme, palette] of Object.entries(PALETTES)) {
  test(`the ${scheme} colors are readable and the fields' edges are clear`, () => {
    for (const color of [palette.text, palette.accent, palette.error, palette.muted]) {
      assert.ok(findContrast(color, palette.background) >= 4.5, `${color} text`);
      assert.ok(findContrast(color, palette.field) >= 4.5, `${color} text on a card`);
      assert.ok(findContrast(color, palette.tint) >= 4.5, `${color} text on a tint`);
    }
    assert.ok(findContrast(palette.onAccent, palette.accentHover) >= 4.5, "hovered button text");
    assert.ok(findContrast(palette.text, palette.field) >= 4.5, "typed text");
    assert.ok(findContrast(palette.onAccent, palette.accent) >= 4.5, "button text");
    for (const edge of [palette.border, palette.accent, palette.error]) {
      assert.ok(findContrast(edge, palette.background) >= 3, `${edge} on the page`);
      assert.ok(findContrast(edge, palette.field) >= 3, `${edge} on a field`);
    }
  });
}

test("text fields have a thin, clean outline", async () => {
  const page = await answerPage("Test", "<p>Hi</p>").text();
  assert.match(page, /input\[type="password"\] \{[^}]*border: 1px solid var\(--border\)/);
  // Focus thickens the field's own border to 2px instead of adding a ring around it.
  assert.match(
    page,
    /input\[type="password"\]:focus \{ outline: none; border-color: var\(--accent\); box-shadow: inset 0 0 0 1px var\(--accent\); \}/,
  );
});

test("the Tabler checkmark is centered in its box", async () => {
  const page = await answerPage("Test", "<p>Hi</p>").text();
  const checkmark = page.match(/\.check input:checked::after \{([^}]*)\}/)?.[1] ?? "";
  assert.match(checkmark, /left: 50%; top: 50%/);
  assert.match(checkmark, /transform: translate\(-50%, -50%\)/);
  assert.match(checkmark, /mask: url\("\/icons\/check\.svg"\)/);
});

test("gives shared pages a skip link and a main landmark", async () => {
  const page = await answerPage("Test", "<h1>Example page</h1>").text();
  assert.match(page, /<a class="skip-link" href="#main">Skip to main content<\/a>/);
  assert.match(page, /<main id="main" tabindex="-1">\s*<h1>Example page<\/h1>\s*<\/main>/);
  assert.match(
    page,
    /<footer><nav aria-label="Footer"><a href="\/privacy">Privacy Policy<\/a> <a href="\/terms">Terms &amp; Conditions<\/a><\/nav><\/footer>/,
  );
});

test("links to the browser icons and allows them through its content policy", async () => {
  const response = answerPage("Test", "<h1>Example page</h1>");
  const page = await response.text();
  assert.match(page, /<link rel="icon" href="\/favicon\.ico"/);
  assert.match(page, /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml"/);
  assert.match(response.headers.get("Content-Security-Policy") ?? "", /img-src 'self'/);
});

test("centers step numbers on their cap height, not the font's line box", async () => {
  const page = await answerPage("Test", "<p>Hi</p>").text();
  assert.match(page, /\.step-number \{[^}]*text-box: trim-both cap alphabetic;/);
});
