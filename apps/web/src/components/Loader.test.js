import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Loader } from "./Loader";

test("uses the Scaly tram mark for shared loading states", () => {
  const html = renderToStaticMarkup(
    createElement(Loader, { label: "Loading invoices..." }),
  );

  expect(html).toContain('role="status"');
  expect(html).toContain('class="scaly-loader-mark scaly-loader-mark--md"');
  expect(html).toContain('class="scaly-loader-track"');
  expect(html).toContain("Loading invoices...");
  expect(html).not.toContain("animate-spin");
});

test("centers page loaders within the responsive main workspace", () => {
  const html = renderToStaticMarkup(createElement(Loader));

  expect(html).toContain("min-h-[calc(100dvh-10rem)]");
  expect(html).toContain("max-[1200px]:min-h-[calc(100dvh-3rem)]");
});
