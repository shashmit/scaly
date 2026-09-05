import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BusinessForm } from "./BusinessModal";
import { FeedbackProvider } from "./components/Feedback";

test("business form preserves a legacy address as billing and exposes separate shipping", () => {
  const html = renderToStaticMarkup(createElement(FeedbackProvider, null, createElement(BusinessForm, {
    business: { _id: "synthetic", name: "Studio", address: "Old billing address", shippingAddress: "Warehouse" }, onSuccess: () => {},
  })));
  expect(html).toContain("Billing address"); expect(html).toContain("Shipping address");
  expect(html).toContain("Old billing address"); expect(html).toContain("Warehouse");
  expect(html).toContain("Same as billing");
});
