import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("dashboard composer is the chat entry point without embedding the transcript", async () => {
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
      suggestions: ["Bill Meridian Labs 12 hours at $95"],
    }),
  );

  expect(html).toContain("Good morning");
  expect(html).toContain("Shashmit");
  expect(html).toContain("<textarea");
  expect(html).toContain("Bill Meridian Labs 12 hours at $95");
  expect(html).not.toContain("chat-messages");
});
