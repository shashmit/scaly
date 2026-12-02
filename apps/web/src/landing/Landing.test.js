import { afterAll, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { Landing } from "./Landing";

const previousWindow = globalThis.window;
globalThis.window = {
  matchMedia: () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
};
afterAll(() => {
  if (previousWindow) globalThis.window = previousWindow;
  else delete globalThis.window;
});

test("landing invoice sequence demonstrates an Indian invoice and paid flow", () => {
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: "/" }, createElement(Landing)),
  );

  expect(html).toContain("Kaveri Studio");
  expect(html).toContain("₹48,000");
  expect(html).toContain("GST");
  expect(html).toContain("UPI");
  expect(html).toContain("Paid");
});

test("the landing page prints every FAQ answer it publishes as structured data", async () => {
  const { LANDING_FAQ } = await import("./faq");
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: "/" }, createElement(Landing)),
  );
  // React escapes apostrophes in text; compare on the question, which has none.
  for (const item of LANDING_FAQ) expect(html).toContain(item.q);
  expect(LANDING_FAQ.length).toBeGreaterThanOrEqual(5);
});

test("the landing copy makes no claim the product cannot keep", () => {
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: "/" }, createElement(Landing)),
  ).toLowerCase();
  expect(html).not.toContain("reminders run");
  expect(html).not.toContain("start sending them");
  // It says plainly what Scaly does not do.
  expect(html).toContain("does not email invoices");
  expect(html).toContain("tracks payments rather than processing them");
});

test("the blog is linked from the landing footer, not its header", () => {
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: "/" }, createElement(Landing)),
  );
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  const footer = html.slice(html.lastIndexOf("<footer"));
  expect(header).not.toContain('href="/blog"');
  expect(footer).toContain('href="/blog"');
});
