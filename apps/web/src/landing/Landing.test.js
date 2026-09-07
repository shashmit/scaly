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

test("landing hero demonstrates an Indian invoice, customer currency, and paid flow", () => {
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: "/" }, createElement(Landing)),
  );

  expect(html).toContain("Kaveri Studio");
  expect(html).toContain("₹48,000");
  expect(html).toContain("INR");
  expect(html).toContain("GST");
  expect(html).toContain("UPI");
  expect(html).toContain("Paid");
});
