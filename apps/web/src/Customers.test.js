import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Customers } from "./Customers";
import { FeedbackProvider } from "./components/Feedback";

test("renders customer actions with the customer table and no search field", () => {
  const html = renderToStaticMarkup(
    createElement(FeedbackProvider, null, createElement(Customers)),
  );

  const tabsIndex = html.indexOf('role="tablist"');
  const connectIndex = html.indexOf("Connect with code");
  const addCustomerIndex = html.indexOf("Add Customer");

  expect(html).not.toContain("Search customers...");
  expect(html).toContain(
    "Connect with another Scaly business using its code, or add a customer manually.",
  );
  expect(tabsIndex).toBeGreaterThan(-1);
  expect(connectIndex).toBeGreaterThan(tabsIndex);
  expect(addCustomerIndex).toBeGreaterThan(tabsIndex);
});

test("a short customer list carries no pager", () => {
  const html = renderToStaticMarkup(
    createElement(FeedbackProvider, null, createElement(Customers)),
  );
  expect(html).not.toContain("list-pager");
});
