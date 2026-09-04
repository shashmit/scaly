import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Onboarding } from "./Onboarding";
import { FeedbackProvider } from "./components/Feedback";

const render = (steps) =>
  renderToStaticMarkup(
    createElement(FeedbackProvider, null, createElement(Onboarding, { steps, onComplete: () => {} })),
  );

test("starts on the business step and cannot be dismissed", () => {
  const html = render(["business", "customer"]);
  expect(html).toContain("Step 1 of 2");
  expect(html).toContain("Set up your business");
  expect(html).toContain("Save and continue");
  expect(html).not.toContain(">Cancel<");
});

test("shows only the customer step when a business already exists", () => {
  const html = render(["customer"]);
  expect(html).toContain("Step 1 of 1");
  expect(html).toContain("Add your first customer");
  expect(html).toContain("Add customer and finish");
});

test("renders nothing when there is nothing left to set up", () => {
  const html = renderToStaticMarkup(createElement(Onboarding, { steps: [], onComplete: () => {} }));
  expect(html).toBe("");
});
