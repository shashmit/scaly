import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("dashboard welcome offers chat and all three invoice reuse choices", async () => {
  const module = await import("./DashboardHero").catch(() => null);
  expect(module?.DashboardHero).toBeFunction();
  if (!module) return;

  const html = renderToStaticMarkup(
    createElement(module.DashboardHero, {
      greeting: "Good morning",
      userName: "Shashmit",
      todayDate: "Thursday, September 4",
      value: "",
      onChange: () => {},
      onSend: () => {},
      sending: false,
      suggestions: ["Which invoices are still outstanding?"],
    }),
  );

  expect(html).toContain("Good morning");
  expect(html).toContain("Shashmit");
  expect(html).toContain("<textarea");
  expect(html).toContain("Which invoices are still outstanding?");
  expect(html).toContain("Create a similar design");
  expect(html).toContain("Reuse the structure");
  expect(html).toContain("Extract &amp; keep the data");
  expect(html).not.toContain("chat-messages");
});
