// Renders the sign-up pages in real browser engines and measures them, for what string checks
// can't see: where things land on screen, and how each engine reads the form's fields.
// CI runs it in WebKit (Safari), Chromium (Chrome, Edge, Arc) and Firefox; set BROWSERS to a
// comma-separated list, like BROWSERS=chromium, to run fewer locally.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { chromium, firefox, webkit } from "playwright";
import { answerPage } from "../../worker/src/html.js";
import { writeProgress, writeSignUpPage } from "../../worker/src/sign-up-pages.js";

const ENGINES = { chromium, webkit, firefox };
const SITE = "https://site.test";
const PUBLIC_FILES = new URL("../../worker/public/", import.meta.url);
const STEPS = ["Connect", "Texts", "Siri"];

/** How far off center, in CSS pixels, still counts as centered: under a tenth of a pixel. */
const CENTERING_TOLERANCE = 0.05;

/** @type {Record<string, () => string>} */
const PAGES = {
  "/sign-up": () => writeSignUpPage({ hasSiri: true }),
  "/progress": () => [0, 1, 2, 3].map((current) => writeProgress(STEPS, current)).join(""),
};

/** @param {import("playwright").Route} route */
async function servePage(route) {
  const { pathname } = new URL(route.request().url());
  const page = PAGES[pathname];
  if (page) {
    const response = answerPage("Test", page());
    return route.fulfill({
      status: response.status,
      contentType: "text/html",
      body: await response.text(),
    });
  }
  try {
    return await route.fulfill({ body: await readFile(new URL(`.${pathname}`, PUBLIC_FILES)) });
  } catch {
    return route.fulfill({ status: 404 });
  }
}

const engineNames = (process.env.BROWSERS ?? Object.keys(ENGINES).join(",")).split(",");

for (const name of engineNames) {
  const engine = ENGINES[/** @type {keyof typeof ENGINES} */ (name.trim())];
  if (!engine) throw new Error(`Unknown browser "${name}". Use chromium, webkit or firefox.`);

  describe(name, () => {
    /** @type {import("playwright").Browser} */
    let browser;
    before(async () => {
      browser = await engine.launch();
    });
    after(async () => {
      await browser.close();
    });

    /** @param {string} path */
    async function openPage(path) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.route(`${SITE}/**`, servePage);
      const page = await context.newPage();
      await page.goto(`${SITE}${path}`);
      await page.evaluate(() => document.fonts.ready);
      return page;
    }

    test("step numbers and checks sit at the center of their circles", async () => {
      const page = await openPage("/progress");
      const marks = await page.$$eval(".step-mark", (elements) =>
        elements.map((mark) => {
          const circle = mark.getBoundingClientRect();
          const drawing = /** @type {SVGSVGElement} */ (mark.firstElementChild);
          const inside = drawing.getBoundingClientRect();
          return {
            kind: drawing.getAttribute("class"),
            dx: inside.x + inside.width / 2 - (circle.x + circle.width / 2),
            dy: inside.y + inside.height / 2 - (circle.y + circle.height / 2),
            round: circle.width === circle.height,
          };
        }),
      );
      assert.equal(marks.length, 12);
      for (const mark of marks) {
        assert.ok(mark.round, `${mark.kind} circle is not round`);
        assert.ok(Math.abs(mark.dx) <= CENTERING_TOLERANCE, `${mark.kind} is ${mark.dx}px across`);
        assert.ok(Math.abs(mark.dy) <= CENTERING_TOLERANCE, `${mark.kind} is ${mark.dy}px down`);
      }
      await page.context().close();
    });

    test("each step number's drawing fills its box exactly, so centering the box centers the ink", async () => {
      const page = await openPage("/progress");
      const gaps = await page.$$eval(".step-number", (drawings) =>
        drawings.map((drawing) => {
          const ink = /** @type {SVGPathElement} */ (drawing.querySelector("path")).getBBox();
          const box = /** @type {SVGSVGElement} */ (drawing).viewBox.baseVal;
          return Math.max(
            Math.abs(ink.x - box.x),
            Math.abs(ink.y - box.y),
            Math.abs(ink.width - box.width),
            Math.abs(ink.height - box.height),
          );
        }),
      );
      assert.equal(gaps.length, 6);
      // Font units, of 2048 to the em.
      for (const gap of gaps) assert.ok(gap <= 1, `a digit's ink is ${gap} units off its box`);
      await page.context().close();
    });

    test("the line between steps runs through the middle of the circles", async () => {
      const page = await openPage("/progress");
      const offsets = await page.$$eval(".progress li:not(:last-child)", (steps) =>
        steps.map((step) => {
          const line = getComputedStyle(step, "::after");
          const mark = /** @type {Element} */ (step.querySelector(".step-mark"));
          const markTop = mark.getBoundingClientRect().top - step.getBoundingClientRect().top;
          const lineMiddle = parseFloat(line.top) + parseFloat(line.height) / 2;
          return lineMiddle - (markTop + mark.getBoundingClientRect().height / 2);
        }),
      );
      assert.equal(offsets.length, 8);
      for (const offset of offsets) {
        assert.ok(Math.abs(offset) <= CENTERING_TOLERANCE, `line is ${offset}px off`);
      }
      await page.context().close();
    });

    test("the browser reads the phone as a phone number and the code as an existing password", async () => {
      const page = await openPage("/sign-up");
      // Firefox doesn't reflect autofill tokens in the autocomplete property, so read the
      // attribute there; the others return the token only if they understood it.
      const readsTokens = name !== "firefox";
      const fields = await page.$eval(
        "#sign-up-form",
        (form, readsTokens) =>
          [...form.querySelectorAll("input:not([type=checkbox])")].map((element) => {
            const input = /** @type {HTMLInputElement} */ (element);
            return {
              name: input.name,
              type: input.type,
              autocomplete: readsTokens ? input.autocomplete : input.getAttribute("autocomplete"),
              rendered: input.getClientRects().length > 0,
              tabIndex: input.tabIndex,
              description: (input.getAttribute("aria-describedby") ?? "")
                .split(" ")
                .filter(Boolean)
                .map((id) => document.getElementById(id)?.textContent ?? ""),
            };
          }),
        readsTokens,
      );
      assert.deepEqual(fields, [
        // Password managers pair the code with this, not with the phone number. AutoFill skips
        // fields that aren't rendered, so it is hidden from view rather than with display: none.
        {
          name: "username",
          type: "text",
          autocomplete: "username",
          rendered: true,
          tabIndex: -1,
          description: [],
        },
        {
          name: "password",
          type: "password",
          autocomplete: "current-password",
          rendered: true,
          tabIndex: 0,
          description: ["Use the code you were given, not a new password."],
        },
        {
          name: "phone",
          type: "tel",
          autocomplete: "tel",
          rendered: true,
          tabIndex: 0,
          description: [],
        },
      ]);
      await page.context().close();
    });

    // WebKit's AutoFill, which every iPhone browser but Safari relies on, takes a text field as a
    // login's username when the next text field in tab order is a password field
    // (computeAutofillElements in WebKit's AutofillElements.cpp). The phone field must not be one.
    test("no text field is followed in tab order by a password field", async () => {
      const page = await openPage("/sign-up");
      /** @type {{ name: string, type: string }[]} */
      const order = [];
      for (let presses = 0; presses < 20; presses += 1) {
        await page.keyboard.press("Tab");
        const field = await page.evaluate(() => {
          const active = document.activeElement;
          return active instanceof HTMLInputElement
            ? { name: active.name, type: active.type }
            : null;
        });
        if (field && order.some(({ name }) => name === field.name)) break;
        if (field) order.push(field);
      }
      const textFields = order.filter(({ type }) => type !== "checkbox");
      assert.deepEqual(
        textFields.map(({ name }) => name),
        ["password", "phone"],
      );
      textFields.forEach((field, index) => {
        const next = textFields[index + 1];
        if (field.type !== "password" && next) {
          assert.notEqual(next.type, "password", `${field.name} would be taken for a username`);
        }
      });
      await page.context().close();
    });
  });
}
