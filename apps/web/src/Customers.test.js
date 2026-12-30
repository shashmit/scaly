import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Customers } from "./Customers";
import { FeedbackProvider } from "./components/Feedback";

test("customers come first, with the action beside the title and no search field", () => {
  const html = renderToStaticMarkup(
    createElement(FeedbackProvider, null, createElement(Customers)),
  );
  expect(html).toContain("Add customer");
  expect(html).not.toContain("Search customers...");
  expect(html).not.toContain("code");
  const tabs = html.slice(html.indexOf('role="tablist"'));
  expect(tabs.indexOf(">Customers<")).toBeGreaterThan(-1);
  expect(tabs.indexOf(">Customers<")).toBeLessThan(tabs.indexOf(">Business<"));
});

test("the page says who a customer is and whose the business is", () => {
  const html = renderToStaticMarkup(
    createElement(FeedbackProvider, null, createElement(Customers)),
  );
  expect(html).toContain("Customers are the people and companies you bill.");
  expect(html).toContain("Business is your own business, the one you bill from.");
});

test("a short customer list carries no pager", () => {
  const html = renderToStaticMarkup(
    createElement(FeedbackProvider, null, createElement(Customers)),
  );
  expect(html).not.toContain("list-pager");
});
