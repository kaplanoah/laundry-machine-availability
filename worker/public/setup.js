// Walks through the steps after sign-up one screen at a time. Without this script the page still
// works: every screen shows, top to bottom, and each button still opens Messages or Shortcuts.
(() => {
  "use strict";

  /**
   * Screens, links and messages on this page are all HTML elements.
   * @param {Element} element
   */
  const toHtmlElement = (element) => /** @type {HTMLElement} */ (element);

  // Siri shortcuts run only on Apple devices, so other devices skip that step.
  const hasSiri = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  const screens = () => Array.from(document.querySelectorAll("[data-screen]"), toHtmlElement);
  if (screens().length === 0) return;

  const unneeded = hasSiri ? "[data-no-siri-only]" : "[data-siri-only]";
  for (const element of document.querySelectorAll(unneeded)) element.remove();
  if (!hasSiri) {
    for (const skip of document.querySelectorAll(".skip")) skip.textContent = "Skip";
  }

  /** @param {HTMLElement} screen */
  function show(screen) {
    for (const other of screens()) other.hidden = other !== screen;
    const heading = screen.querySelector("h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }

  /** @param {HTMLElement} from */
  function showNext(from) {
    const all = screens();
    const next = all[all.indexOf(from) + 1];
    if (next) show(next);
  }

  for (const screen of screens().slice(1)) screen.hidden = true;

  for (const control of document.querySelectorAll("[data-next]")) {
    // Messages opens over the page, so the next step is waiting on return.
    control.addEventListener("click", () => {
      const screen = control.closest("[data-screen]");
      if (screen) setTimeout(() => showNext(toHtmlElement(screen)), 0);
    });
  }

  for (const link of document.querySelectorAll("a[data-copy]")) {
    const href = link.getAttribute("href") ?? "";
    let copyFailed = false;
    link.addEventListener("click", async (event) => {
      const container = link.closest("[data-screen]");
      const screen = container && toHtmlElement(container);
      const code = document.getElementById(link.getAttribute("data-copy") ?? "");
      const error = document.getElementById("copy-error");
      if (!screen || !code || copyFailed) {
        if (screen) showNext(screen);
        return;
      }
      event.preventDefault();
      try {
        await navigator.clipboard.writeText(code.textContent?.trim() ?? "");
      } catch {
        // A second tap goes on to Shortcuts, so the person can copy by hand and still continue.
        copyFailed = true;
        if (error) error.hidden = false;
        return;
      }
      showNext(screen);
      window.location.href = href;
    });
  }
})();
